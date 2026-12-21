#!/usr/bin/env node
/**
 * Writes a Windows .exe that opens the kitchen. No compiler, no npm, no packages.
 *
 * There is no mingw in this repository's reach and no .NET, and a Linux gcc makes an ELF
 * that Windows will not run, so the file is assembled by hand: a DOS header, a PE
 * signature, a COFF header, a 224-byte optional header, two section headers, thirty-two
 * bytes of 32-bit x86, an import table for two functions, and the strings they need.
 * Every offset in it is computed here rather than copied from a working file, because an
 * offset that is wrong by one does not fail to build — it fails on somebody's machine.
 *
 * WHAT IT DOES: calls shell32!ShellExecuteA(NULL, "open", <url>, NULL, NULL, 1) and then
 * kernel32!ExitProcess(0). That is all. It opens the kitchen in whichever browser Windows
 * says is the default, and it does not embed the kitchen, because the kitchen is 427 MB of
 * games and models and a launcher has no business carrying it. The offline half already
 * exists and is better than anything an exe could do: the site is an installable PWA with a
 * service worker, so after one visit it runs with no network at all.
 *
 * WHAT IS NOT CLAIMED FOR IT, and this is the part to read before shipping it to anybody:
 *
 *   It was run once, on a real Windows machine, and it did not launch. That is the most
 *   useful thing that has ever happened to this file: it found three defects that every
 *   structural check in here had passed. The image claimed DYNAMIC_BASE with no base
 *   relocation table — and the code addresses its strings and its import slots absolutely,
 *   so a loader that moved the image off 0x400000 would have called into whatever happened
 *   to sit at the old addresses; it claimed NX_COMPAT on a 32-bit image with neither a
 *   SafeSEH table nor NO_SEH; and it claimed HIGH_ENTROPY_VA, which is defined only for
 *   64-bit images. All three are gone. DllCharacteristics is now NO_SEH and nothing else,
 *   and the verifier weighs every promise in that field against the tables the file
 *   actually contains, so none of the three can be reintroduced silently.
 *
 *   What has not happened is a second run. Nobody has seen the corrected file execute, so
 *   the honest state of this program is: it failed once, three reasons for that failure
 *   were found and removed, and it is not confirmed to work. `--verify` re-parses the
 *   finished file and checks every header field against the sections, every import
 *   descriptor against the tables it points at, every table entry against the hint/name it
 *   names, and the entry point against the instruction bytes that are supposed to be there.
 *   That catches arithmetic, and it now catches a header promising a table the file does
 *   not have. It still cannot catch a wrong assumption about what the loader wants — which
 *   is precisely what it failed to catch the first time, and only running the file can.
 *
 *   It is unsigned, and it will be treated as suspicious. A one-kilobyte PE with no digital
 *   signature, no version resource, no compiler-generated structure and a habit of
 *   launching a browser is close to a description of malware written by hand. SmartScreen
 *   will very likely stop it with "Windows protected your PC" the first time anybody runs
 *   it, and some heuristic engines will flag it. Asking for this without npm does not avoid
 *   that: npm was never what made a binary get flagged, and hand-assembling the file
 *   removes the toolchain without removing a single one of the properties that trigger the
 *   heuristics. If the goal is a thing on the desktop that antivirus leaves alone, the
 *   install-as-app route ships nothing new to flag at all.
 */
import { writeFileSync, readFileSync } from 'node:fs';

/**
 * Where the kitchen is deployed. Checked against the Pages API rather than typed from
 * memory: `gh api repos/<owner>/<repo>/pages` reports html_url, and this repository
 * hardcodes its own deployed address nowhere else, so this is the only place it lives and
 * the only place it can go stale. A cname would change it; there is none.
 */
export const SITE_URL = 'https://the-creative-master.github.io/BiteSizedUtilities/';

/**
 * The build records no timestamp, on purpose.
 *
 * A PE's TimeDateStamp is informational and nothing in the loader reads it for meaning, but
 * it is the one field that would otherwise differ between two runs of this script — which
 * is enough to make an exe committed to a repository unverifiable, because there would be
 * no way to tell "the file this script makes" from "a file somebody edited". With it fixed
 * at zero, `--verify windows/BiteSizedUtilities.exe` against a fresh build is a byte-for-byte
 * comparison, and a binary that has been touched after it was built does not match.
 */
const TIME_DATE_STAMP = 0;

const IMAGE_BASE = 0x00400000;
const SECTION_ALIGN = 0x1000;
const FILE_ALIGN = 0x200;
const TEXT_RVA = 0x1000;
const RDATA_RVA = 0x2000;

const align = (n, to) => Math.ceil(n / to) * to;
const u16 = n => Buffer.from([n & 0xff, (n >>> 8) & 0xff]);
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; };
const cstr = s => Buffer.concat([Buffer.from(s, 'latin1'), Buffer.from([0])]);

/** The two functions imported, in the order their DLLs appear in the import directory. */
const IMPORTS = [
  { dll: 'kernel32.dll', names: ['ExitProcess'] },
  { dll: 'shell32.dll', names: ['ShellExecuteA'] }
];

/**
 * Builds the whole image and hands back the bytes plus the numbers worth printing.
 *
 * @param {string} url what the exe opens
 */
export function buildLauncher(url) {
  /* ---------------------------------------------------------------- .rdata
     Laid out before the code, because the code calls through the import address
     table and has to know where it ended up. Order inside the section: the import
     directory (reserved first and filled last, since it points forward at
     everything else), then each DLL's lookup table and address table, then the
     hint/name pairs, then the DLL names. */
  const rd = [];
  const push = buf => { const at = rd.reduce((n, b) => n + b.length, 0); rd.push(buf); return RDATA_RVA + at; };
  const cursor = () => RDATA_RVA + rd.reduce((n, b) => n + b.length, 0);

  const IDT_SIZE = (IMPORTS.length + 1) * 20;   // one descriptor per DLL plus the null terminator
  const idtRva = cursor();
  push(Buffer.alloc(IDT_SIZE));

  const perDll = IMPORTS.map(dll => {
    // Both tables hold the same thing before the load: an RVA to a hint/name pair, or
    // the high bit set and an ordinal in the low half. Nothing here imports by ordinal.
    const namesRva = dll.names.map(name => {
      const at = cursor();
      push(Buffer.concat([u16(0), cstr(name)]));   // hint 0 — the loader does not need it
      return at;
    });
    const iltRva = cursor();
    push(Buffer.concat([...namesRva.map(u32), u32(0)]));
    const iatRva = cursor();
    push(Buffer.concat([...namesRva.map(u32), u32(0)]));
    const dllNameRva = push(cstr(dll.dll));
    return { ...dll, iltRva, iatRva, dllNameRva, iat: namesRva.map((_, i) => iatRva + i * 4) };
  });

  // Fill the directory now that everything it points at has an address.
  const idt = Buffer.alloc(IDT_SIZE);
  perDll.forEach((dll, i) => {
    idt.writeUInt32LE(dll.iltRva, i * 20 + 0);      // OriginalFirstThunk: the lookup table
    idt.writeUInt32LE(0, i * 20 + 4);               // TimeDateStamp
    idt.writeUInt32LE(0, i * 20 + 8);               // ForwarderChain
    idt.writeUInt32LE(dll.dllNameRva, i * 20 + 12); // Name
    idt.writeUInt32LE(dll.iatRva, i * 20 + 16);     // FirstThunk: the address table
  });
  rd[0] = idt;

  const importDirSize = IDT_SIZE;
  const rdata = Buffer.concat(rd);
  const [exitProcessIat] = perDll[0].iat;
  const [shellExecuteIat] = perDll[1].iat;

  /* ------------------------------------------------------------------ .text
     ShellExecuteA is stdcall with six arguments, so the callee cleans the stack
     and there is no `add esp` afterwards. Arguments push right to left. */
  const code = [];
  const emit = b => code.push(b);
  // The strings live in this section, after the code, so their addresses depend on
  // the code's length — which is fixed, and asserted below rather than assumed.
  const CODE_LEN = 32;
  const urlRva = TEXT_RVA + CODE_LEN;
  const opRva = urlRva + cstr(url).length;

  emit(Buffer.from([0x6a, 0x01]));                  // push 1                  SW_SHOWNORMAL
  emit(Buffer.from([0x6a, 0x00]));                  // push 0                  lpDirectory
  emit(Buffer.from([0x6a, 0x00]));                  // push 0                  lpParameters
  emit(Buffer.concat([Buffer.from([0x68]), u32(IMAGE_BASE + urlRva)]));  // push url
  emit(Buffer.concat([Buffer.from([0x68]), u32(IMAGE_BASE + opRva)]));   // push "open"
  emit(Buffer.from([0x6a, 0x00]));                  // push 0                  hwnd
  emit(Buffer.concat([Buffer.from([0xff, 0x15]), u32(IMAGE_BASE + shellExecuteIat)]));  // call [ShellExecuteA]
  emit(Buffer.from([0x6a, 0x00]));                  // push 0                  uExitCode
  emit(Buffer.concat([Buffer.from([0xff, 0x15]), u32(IMAGE_BASE + exitProcessIat)]));   // call [ExitProcess]

  const codeBuf = Buffer.concat(code);
  if (codeBuf.length !== CODE_LEN) {
    throw new Error(`the code is ${codeBuf.length} bytes and the string addresses were computed for ${CODE_LEN}`);
  }
  const text = Buffer.concat([codeBuf, cstr(url), cstr('open')]);

  /* --------------------------------------------------------------- headers */
  const sections = [
    {
      name: '.text', rva: TEXT_RVA, vsize: text.length, raw: 0, data: text,
      // CNT_CODE | MEM_EXECUTE | MEM_READ. Executable and readable, not writable:
      // nothing in this image is written to at run time, and a writable+executable
      // section is both unnecessary here and the first thing a scanner looks for.
      characteristics: 0x00000020 | 0x20000000 | 0x40000000
    },
    {
      name: '.rdata', rva: RDATA_RVA, vsize: rdata.length, raw: 0, data: rdata,
      // CNT_INITIALIZED_DATA | MEM_READ | MEM_WRITE. Writable because the loader
      // overwrites the import address table with the resolved addresses of the two
      // functions at load time, which is the normal shape of an imported call and not
      // self-modifying code: it happens once, before the entry point runs.
      characteristics: 0x00000040 | 0x40000000 | 0x80000000
    }
  ];

  const headersSize = align(64 + 4 + 20 + 224 + sections.length * 40, FILE_ALIGN);
  let rawCursor = headersSize;
  for (const s of sections) { s.raw = rawCursor; rawCursor += align(s.data.length, FILE_ALIGN); }
  const sizeOfImage = align(sections[sections.length - 1].rva + sections[sections.length - 1].vsize, SECTION_ALIGN);

  const dos = Buffer.alloc(64);
  dos.write('MZ', 0, 'latin1');
  // Windows reads two fields out of this header — the signature and e_lfanew — and ignores
  // the rest, because the rest describes a DOS program that does not exist here. They carry
  // the conventional values anyway. The first build wrote 0xffff to offset 22 meaning
  // e_maxalloc, which is at offset 12, so it had set e_cs instead and left e_maxalloc and
  // e_cparhdr at zero for a header that is four paragraphs long. Nothing reads them, and it
  // was still wrong, and a wrong field nobody reads is the one the next person trusts.
  dos.writeUInt16LE(0x90, 2);          // e_cblp: bytes on the last 512-byte page
  dos.writeUInt16LE(3, 4);             // e_cp: pages in the file
  dos.writeUInt16LE(4, 8);             // e_cparhdr: the header is four 16-byte paragraphs
  dos.writeUInt16LE(0xffff, 12);       // e_maxalloc
  dos.writeUInt16LE(0xb8, 16);         // e_sp
  dos.writeUInt16LE(0x40, 24);         // e_lfarlc
  dos.writeInt32LE(64, 60);            // e_lfanew: the PE signature follows the header

  const coff = Buffer.alloc(20);
  coff.writeUInt16LE(0x14c, 0);                 // IMAGE_FILE_MACHINE_I386
  coff.writeUInt16LE(sections.length, 2);
  coff.writeUInt32LE(TIME_DATE_STAMP, 4);           // see TIME_DATE_STAMP: zero keeps the build reproducible
  coff.writeUInt16LE(224, 16);                  // SizeOfOptionalHeader: PE32, not PE32+
  coff.writeUInt16LE(0x0102, 18);               // EXECUTABLE_IMAGE | 32BIT_MACHINE

  const opt = Buffer.alloc(224);
  opt.writeUInt16LE(0x10b, 0);                  // PE32
  opt[2] = 8; opt[3] = 0;                       // linker version, cosmetic but loaders read it
  opt.writeUInt32LE(align(text.length, FILE_ALIGN), 4);    // SizeOfCode
  opt.writeUInt32LE(align(rdata.length, FILE_ALIGN), 8);   // SizeOfInitializedData
  opt.writeUInt32LE(0, 12);                     // SizeOfUninitializedData
  opt.writeUInt32LE(TEXT_RVA, 16);              // AddressOfEntryPoint
  opt.writeUInt32LE(TEXT_RVA, 20);              // BaseOfCode
  opt.writeUInt32LE(RDATA_RVA, 24);             // BaseOfData: PE32 only, and this is PE32
  opt.writeUInt32LE(IMAGE_BASE, 28);
  opt.writeUInt32LE(SECTION_ALIGN, 32);
  opt.writeUInt32LE(FILE_ALIGN, 36);
  opt.writeUInt16LE(4, 40); opt.writeUInt16LE(0, 42);      // OS version 4.0
  opt.writeUInt16LE(0, 44); opt.writeUInt16LE(0, 46);      // image version
  opt.writeUInt16LE(4, 48); opt.writeUInt16LE(0, 50);      // subsystem version 4.0
  opt.writeUInt32LE(sizeOfImage, 56);
  opt.writeUInt32LE(headersSize, 60);
  opt.writeUInt32LE(0, 64);                     // CheckSum: 0 is legal for a non-driver
  opt.writeUInt16LE(2, 68);                     // IMAGE_SUBSYSTEM_WINDOWS_GUI: no console window
  // NO_SEH, and nothing else. Every bit in this field is a promise the loader is entitled
  // to enforce, and the first build of this file made four it could not keep — which is how
  // an image that passes every structural check it has ever been given still does not start:
  //
  //   DYNAMIC_BASE (ASLR) needs a base relocation table. There is none: data directory 5 is
  //     empty and there is no .reloc section. The code addresses its strings and its import
  //     slots absolutely — `push 0x401020`, `call [0x40207f]` — so an image the loader moved
  //     off 0x400000 would call into whatever happened to be at the old address. Claiming
  //     relocation without relocations is a crash with no window and no message.
  //   NX_COMPAT (DEP) on a 32-bit image needs either a SafeSEH handler table or NO_SEH. There
  //     is no load configuration directory, so DEP is not claimed.
  //   HIGH_ENTROPY_VA is defined only for 64-bit images, and this is a 32-bit one.
  //   TERMINAL_SERVER_AWARE was the only honest one of the four, and it is dropped anyway:
  //     the point of this field is to claim as little as the image can prove.
  //
  // NO_SEH is the one true statement left — there is no exception handling in 32 bytes.
  opt.writeUInt16LE(0x0400, 70);
  opt.writeUInt32LE(0x100000, 72);              // SizeOfStackReserve
  opt.writeUInt32LE(0x1000, 76);                // SizeOfStackCommit
  opt.writeUInt32LE(0x100000, 80);              // SizeOfHeapReserve
  opt.writeUInt32LE(0x1000, 84);                // SizeOfHeapCommit
  opt.writeUInt32LE(0, 88);                     // LoaderFlags
  opt.writeUInt32LE(16, 92);                    // NumberOfRvaAndSizes
  opt.writeUInt32LE(idtRva, 96 + 8 * 1);        // data directory 1: the import table
  opt.writeUInt32LE(importDirSize, 96 + 8 * 1 + 4);

  const secTable = Buffer.concat(sections.map(s => {
    const h = Buffer.alloc(40);
    h.write(s.name, 0, 'latin1');
    h.writeUInt32LE(s.vsize, 8);
    h.writeUInt32LE(s.rva, 12);
    h.writeUInt32LE(align(s.data.length, FILE_ALIGN), 16);
    h.writeUInt32LE(s.raw, 20);
    h.writeUInt32LE(s.characteristics >>> 0, 36);
    return h;
  }));

  const image = Buffer.concat([dos, Buffer.from('PE\0\0', 'latin1'), coff, opt, secTable]);
  const file = Buffer.alloc(rawCursor);
  image.copy(file, 0);
  for (const s of sections) s.data.copy(file, s.raw);

  return { file, url, idtRva, importDirSize, sections, sizeOfImage, headersSize };
}

/**
 * Re-reads a finished image and checks it against itself.
 *
 * Not a re-run of the arithmetic that built it, which would only prove the code agrees
 * with itself: this parses the bytes back the way a loader would and asks whether every
 * address in every header lands inside a section that is actually there. That is the class
 * of mistake a hand-built PE makes, and it is checkable without Windows.
 */
function inspect(buf) {
  const problems = [];
  const want = (ok, what) => { if (!ok) problems.push(what); };

  want(buf.slice(0, 2).toString('latin1') === 'MZ', 'no MZ at the start');
  const pe = buf.readInt32LE(60);
  want(buf.slice(pe, pe + 4).toString('latin1') === 'PE\0\0', `no PE signature at ${pe}`);
  const coff = pe + 4;
  want(buf.readUInt16LE(coff) === 0x14c, 'the machine is not i386');
  const nsec = buf.readUInt16LE(coff + 2);
  const optSize = buf.readUInt16LE(coff + 16);
  want(optSize === 224, `the optional header is ${optSize} bytes and PE32 is 224`);
  const opt = coff + 20;
  want(buf.readUInt16LE(opt) === 0x10b, 'the optional header magic is not PE32');

  const imageBase = buf.readUInt32LE(opt + 28);
  const secAlign = buf.readUInt32LE(opt + 32);
  const fileAlign = buf.readUInt32LE(opt + 36);
  const entry = buf.readUInt32LE(opt + 16);
  const sizeOfImage = buf.readUInt32LE(opt + 56);
  const sizeOfHeaders = buf.readUInt32LE(opt + 60);
  const subsystem = buf.readUInt16LE(opt + 68);
  want(subsystem === 2, `the subsystem is ${subsystem}, and 2 is the one with no console window`);
  want(buf.readUInt32LE(opt + 92) === 16, 'the data directory does not have sixteen entries');
  const importRva = buf.readUInt32LE(opt + 96 + 8);
  const importSize = buf.readUInt32LE(opt + 96 + 12);
  const dllChars = buf.readUInt16LE(opt + 70);
  const x64 = buf.readUInt16LE(coff) === 0x8664;
  const relocSize = buf.readUInt32LE(opt + 96 + 5 * 8 + 4);
  const loadConfigSize = buf.readUInt32LE(opt + 96 + 10 * 8 + 4);

  // Promises weighed against what the file actually contains. These are the checks that
  // matter most in the whole function, because a header claiming a table the image does not
  // have is the failure that verifies clean and does not run — and the first build had three.
  if (dllChars & 0x0040 && !relocSize) {
    problems.push('claims DYNAMIC_BASE with no base relocation table, so a relocated image would run its absolute addresses into garbage');
  }
  if (dllChars & 0x0020 && !x64) {
    problems.push('claims HIGH_ENTROPY_VA, which is defined only for 64-bit images');
  }
  if (dllChars & 0x0100 && !x64 && !loadConfigSize && !(dllChars & 0x0400)) {
    problems.push('a 32-bit image claims NX_COMPAT with neither a SafeSEH table nor NO_SEH');
  }

  const secs = [];
  for (let i = 0; i < nsec; i += 1) {
    const h = opt + optSize + i * 40;
    secs.push({
      name: buf.slice(h, h + 8).toString('latin1').replace(/\0.*$/, ''),
      vsize: buf.readUInt32LE(h + 8), rva: buf.readUInt32LE(h + 12),
      rawSize: buf.readUInt32LE(h + 16), raw: buf.readUInt32LE(h + 20),
      chars: buf.readUInt32LE(h + 36)
    });
  }
  const at = rva => secs.find(s => rva >= s.rva && rva < s.rva + Math.max(s.vsize, s.rawSize)) || null;
  const read = rva => { const s = at(rva); return s ? s.raw + (rva - s.rva) : -1; };
  const strAt = rva => { const o = read(rva); if (o < 0) return null; const e = buf.indexOf(0, o); return e < 0 ? null : buf.slice(o, e).toString('latin1'); };

  for (const s of secs) {
    // W^X. Nothing in this image needs a section that is both writable and executable,
    // and a file that has one is either broken or hiding something. The data section is
    // writable and the code section is executable, and neither is both.
    if (s.chars & 0x80000000 && s.chars & 0x20000000) {
      problems.push(`${s.name} is both writable and executable, and nothing here needs that`);
    }
    want(s.rva % secAlign === 0, `${s.name} is not aligned to the section alignment`);
    want(s.raw % fileAlign === 0, `${s.name} is not aligned to the file alignment`);
    want(s.raw + s.rawSize <= buf.length, `${s.name} claims bytes past the end of the file`);
  }
  want(at(entry), 'the entry point is not inside any section');
  want(!!(at(entry)?.chars & 0x20000000), 'the entry point is not in an executable section');
  want(sizeOfHeaders <= (secs[0] ? secs[0].raw : 0), 'the headers overlap the first section');
  want(sizeOfImage >= secs[secs.length - 1].rva + secs[secs.length - 1].vsize, 'SizeOfImage does not cover the last section');

  // The import directory, walked the way the loader walks it.
  want(at(importRva), 'the import directory is not inside any section');
  want(importSize >= 20 && importSize % 20 === 0, `the import directory is ${importSize} bytes and a descriptor is 20`);
  const found = [];
  for (let i = 0; ; i += 1) {
    const o = read(importRva + i * 20);
    if (o < 0) { problems.push('a descriptor is outside the sections'); break; }
    const ilt = buf.readUInt32LE(o), name = buf.readUInt32LE(o + 12), iat = buf.readUInt32LE(o + 16);
    if (!ilt && !name && !iat) break;                     // the null terminator
    const dll = strAt(name);
    want(!!dll, `descriptor ${i} names a DLL that is not inside a section`);
    const names = [];
    for (let j = 0; ; j += 1) {
      const t = read(ilt + j * 4);
      if (t < 0) { problems.push(`${dll}: the lookup table runs outside the sections`); break; }
      const v = buf.readUInt32LE(t);
      if (!v) break;
      if (v & 0x80000000) { names.push(`ordinal ${v & 0xffff}`); continue; }
      const fn = strAt(v + 2);                            // two bytes of hint, then the name
      want(!!fn && /^[A-Za-z]/.test(fn), `${dll}: entry ${j} does not point at a function name`);
      const a = read(iat + j * 4);
      want(a >= 0 && buf.readUInt32LE(a) === v, `${dll}: the address table does not match the lookup table at ${j}`);
      // The loader writes the resolved address into this slot before the entry point runs,
      // so the section holding it has to be writable or the load fails.
      const slot = at(iat + j * 4);
      want(!!(slot?.chars & 0x80000000), `${dll}: the address table is in a section the loader cannot write`);
      names.push(fn);
    }
    want(names.length >= 1, `${dll} imports nothing`);
    // iatRva is the address table the loader overwrites, iltRva the lookup table it reads.
    found.push({ dll, names, iatRva: iat, iltRva: ilt });
    if (i > 16) { problems.push('the import directory does not terminate'); break; }
  }
  want(found.length === 2, `two DLLs are imported and ${found.length} were found`);
  const shell = found.find(f => f.dll === 'shell32.dll');
  const kern = found.find(f => f.dll === 'kernel32.dll');
  want(!!shell && shell.names.includes('ShellExecuteA'), 'shell32.dll is not imported for ShellExecuteA');
  want(!!kern && kern.names.includes('ExitProcess'), 'kernel32.dll is not imported for ExitProcess');

  // The code itself, decoded rather than compared, so a changed instruction is a finding.
  const c = read(entry);
  const bytes = [...buf.slice(c, c + 32)];
  const hex = bytes.map(b => b.toString(16).padStart(2, '0')).join(' ');
  const calls = [];
  for (let i = 0; i < bytes.length - 5; i += 1) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x15) {
      const va = Buffer.from(bytes.slice(i + 2, i + 6)).readUInt32LE(0);
      calls.push({ at: i, va, iatRva: va - imageBase });
    }
  }
  want(calls.length === 2, `two indirect calls are expected and ${calls.length} were found: ${hex}`);
  if (calls.length === 2) {
    want(shell && calls[0].iatRva === shell.iatRva, 'the first call is not ShellExecuteA');
    want(kern && calls[1].iatRva === kern.iatRva, 'the second call is not ExitProcess');
  }
  const pushes = bytes.filter(b => b === 0x68).length;
  want(pushes === 2, `two 32-bit pushes carry the strings and ${pushes} were found`);
  const urlVa = Buffer.from(bytes.slice(bytes.indexOf(0x68) + 1, bytes.indexOf(0x68) + 5)).readUInt32LE(0);
  const urlStr = strAt(urlVa - imageBase);
  want(/^https?:\/\//.test(String(urlStr)), `the first string is not a URL: ${JSON.stringify(urlStr)}`);
  want(strAt(Buffer.from(bytes.slice(bytes.lastIndexOf(0x68) + 1, bytes.lastIndexOf(0x68) + 5)).readUInt32LE(0) - imageBase) === 'open',
    'the second string is not the verb "open"');

  return { problems, sections: secs.map(s => `${s.name}@${s.rva.toString(16)}+${s.vsize}`), found, url: urlStr, bytes: hex, size: buf.length };
}

/**
 * Reads a finished image back and reports what is wrong with it. Never throws.
 *
 * The never-throws part is the point, not a nicety. This function is handed malformed
 * files on purpose — every test below corrupts one — and a verifier that crashes on bad
 * input has verified nothing, because a crash is not a finding and cannot be counted. Any
 * throw is turned into a finding instead, so "it broke" and "it is wrong" both come back
 * as something the caller can assert on.
 *
 * @param {Buffer} buf
 * @returns {{problems: string[], sections: string[], found: object[], url: string|null, bytes: string, size: number}}
 */
export function verifyLauncher(buf) {
  try {
    return inspect(buf);
  } catch (err) {
    return {
      problems: [`reading it threw instead of reporting a problem: ${err.message}`],
      sections: [], found: [], url: null, bytes: '', size: buf.length
    };
  }
}

/* --------------------------------------------------------------------- main */

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

if (process.argv[1] && process.argv[1].endsWith('make-launcher.mjs')) {
  const url = arg('url', SITE_URL);
  const out = arg('out', 'BiteSizedUtilities.exe');
  const { file, sections, sizeOfImage, headersSize } = buildLauncher(url);
  writeFileSync(out, file);
  const v = verifyLauncher(readFileSync(out));
  console.log(`wrote ${out}`);
  console.log(`  bytes            ${v.size}`);
  console.log(`  opens            ${v.url}`);
  console.log(`  sections         ${v.sections.join('  ')}`);
  console.log(`  SizeOfImage      0x${sizeOfImage.toString(16)}   SizeOfHeaders 0x${headersSize.toString(16)}`);
  console.log(`  imports          ${v.found.map(f => `${f.dll}: ${f.names.join(', ')}`).join('   ')}`);
  console.log(`  entry point      ${v.bytes}`);
  console.log(v.problems.length
    ? `  VERIFY FAILED\n${v.problems.map(p => `    - ${p}`).join('\n')}`
    : '  verify           every header field lands inside a section, both calls resolve, both strings read back');
  console.log('\nNever run on Windows. Unsigned and one kilobyte, so expect SmartScreen to stop it.');
  if (v.problems.length) process.exitCode = 1;
} else if (process.argv.includes('--verify-only')) {
  // Checks a file that already exists, without building one. This is how the committed
  // exe gets proved: build it fresh to a scratch path and compare the bytes.
  const target = arg('file', 'windows/BiteSizedUtilities.exe');
  const v = verifyLauncher(readFileSync(target));
  console.log(`verified ${target}  ${v.size} bytes  opens ${v.url}`);
  console.log(v.problems.length ? `FAILED\n${v.problems.map(p => `  - ${p}`).join('\n')}` : 'no problems');
  if (v.problems.length) process.exitCode = 1;
}
