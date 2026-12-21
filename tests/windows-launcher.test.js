/**
 * A Windows executable, built by hand, with nothing installed to build it with.
 *
 * There is no mingw, no .NET and no compiler in reach here, and the request was explicit
 * about not using npm, so `scripts/make-launcher.mjs` writes the file itself: DOS header,
 * PE signature, COFF header, a 224-byte PE32 optional header, two sections, thirty-two
 * bytes of 32-bit x86, an import table for two functions and the strings they need. These
 * tests are the only thing standing between that and "an unread blob that might work".
 *
 * Two kinds of assertion, and the second kind is the one that carries the weight:
 *
 *  - structural pins. That the magic numbers are the right magic numbers, that the image
 *    is 32-bit, that the subsystem is GUI, that exactly two functions are imported. These
 *    are cheap and they would catch a builder that drifted.
 *  - the corruption battery. Every entry in it takes a correct image, breaks one thing,
 *    and asserts that the verifier notices. Without this, `verifyLauncher` reporting zero
 *    problems proves only that the builder and the verifier agree with each other, which
 *    is exactly the self-consistency a hand-written binary is most likely to have. A
 *    verifier that has never been shown a wrong file has never verified anything.
 *
 * WHAT CANNOT BE ASSERTED FROM HERE, in case it is ever assumed otherwise:
 *
 *   This file was run once on a real Windows machine and it did not launch. Three header
 *   promises it could not keep were found and removed, and nobody has seen the corrected
 *   file run — so nothing here is confirmed to work, and these tests cannot change that. What is proved is that the arithmetic is
 *   internally consistent and that a broken image is detected — not that the loader agrees
 *   with any of it. An assumption about what the loader wants would survive every test
 *   below.
 *
 *   It is unsigned and 1.5 kilobytes, and both of those make it look like malware. Expect
 *   SmartScreen to stop it. The request was to build an exe without npm because antivirus
 *   complains; npm was never what caused the complaints, and hand-assembling the file
 *   removes the toolchain without removing a single property that triggers a heuristic.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLauncher, verifyLauncher, SITE_URL } from '../scripts/make-launcher.mjs';

const COMMITTED = 'windows/BiteSizedUtilities.exe';
const { file } = buildLauncher(SITE_URL);
const v = verifyLauncher(file);

/** Reads the headers back out of a finished image, so corruption can be aimed by meaning. */
function parse(buf) {
  const pe = buf.readInt32LE(60);
  const coff = pe + 4;
  const opt = coff + 20;
  const nsec = buf.readUInt16LE(coff + 2);
  const optSize = buf.readUInt16LE(coff + 16);
  const table = opt + optSize;
  const secs = [];
  for (let i = 0; i < nsec; i += 1) {
    const h = table + i * 40;
    secs.push({
      name: buf.slice(h, h + 8).toString('latin1').replace(/\0+$/, ''),
      vsize: buf.readUInt32LE(h + 8),
      rva: buf.readUInt32LE(h + 12),
      rawSize: buf.readUInt32LE(h + 16),
      raw: buf.readUInt32LE(h + 20),
      chars: buf.readUInt32LE(h + 36),
      headerAt: h
    });
  }
  return {
    pe, coff, opt, table, secs, nsec,
    entry: buf.readUInt32LE(opt + 16),
    imageBase: buf.readUInt32LE(opt + 28),
    subsystem: buf.readUInt16LE(opt + 68),
    dllChars: buf.readUInt16LE(opt + 70),
    dirs: buf.readUInt32LE(opt + 92),
    importRva: buf.readUInt32LE(opt + 96 + 8),
    importSize: buf.readUInt32LE(opt + 96 + 12)
  };
}

const p = parse(file);
/** RVA to file offset, through whichever section claims the address. */
const atRva = (rva) => {
  const s = p.secs.find(x => rva >= x.rva && rva < x.rva + Math.max(x.vsize, x.rawSize));
  return s ? s.raw + (rva - s.rva) : -1;
};
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; };
const u16 = n => Buffer.from([n & 0xff, (n >>> 8) & 0xff]);
/** A copy of the image with `bytes` written at `offset`. The original is never touched. */
const patch = (offset, bytes) => { const b = Buffer.from(file); Buffer.from(bytes).copy(b, offset); return b; };

test('it is a PE, and every magic number in the first ninety bytes is the right one', () => {
  assert.equal(file.slice(0, 2).toString('latin1'), 'MZ', 'a Windows executable starts with the DOS stub signature');
  assert.equal(file.readInt32LE(60), 64, 'e_lfanew says where the PE signature is, and here it is immediately after the stub');
  assert.equal(file.slice(64, 68).toString('latin1'), 'PE\0\0', 'then the PE signature itself');
  assert.equal(file.readUInt16LE(p.coff), 0x14c, 'the machine is i386');
  assert.equal(p.nsec, 2, 'two sections: code, and the data the imports live in');
  assert.equal(file.readUInt16LE(p.coff + 16), 224, 'the optional header is 224 bytes, which is PE32 and not PE32+');
  assert.equal(file.readUInt16LE(p.opt), 0x10b, 'and its magic agrees');
  assert.equal(p.dirs, 16, 'sixteen data directories are declared, which is what the header reserves space for');
  assert.equal(p.imageBase, 0x00400000, 'the conventional base for a 32-bit exe, which is where it will load, because nothing here can be relocated');
  // The DOS stub fields Windows never reads, pinned because the first build had them wrong
  // in a way nothing would ever have noticed: 0xffff written to e_cs while meaning
  // e_maxalloc, which is ten bytes earlier.
  assert.equal(file.readUInt16LE(8), 4, 'e_cparhdr: the header is four 16-byte paragraphs');
  assert.equal(file.readUInt16LE(12), 0xffff, 'e_maxalloc, at offset 12 and not 22');
  assert.equal(file.readUInt16LE(22), 0, 'and e_cs is left at zero, which is what it was for');
});

test('the verifier finds nothing wrong with the image the builder made', () => {
  // The baseline every corruption test is measured against. Without this one, "no
  // problems" below would be indistinguishable from "the verifier never ran".
  assert.deepEqual(v.problems, [], 'a freshly built image passes its own check');
  assert.equal(v.size, file.length, 'and the check read the whole file it was handed');
});

test('it is 1536 bytes, and that size is a fact about it rather than an accident', () => {
  assert.equal(file.length, 1536, 'two 512-byte sections after 512 bytes of headers');
  assert.ok(file.length < 4096, 'and it stays under four kilobytes, because nothing here has any reason to grow');
  assert.deepEqual(v.sections, ['.text@1000+95', '.rdata@2000+147'],
    'ninety-five bytes of code and strings, one hundred forty-seven of import tables');
  assert.equal(p.secs[0].rawSize, 512, 'each section is padded to the file alignment');
  assert.equal(p.secs[1].rawSize, 512, 'which is why the file is a round number and not 242');
});

test('it is a 32-bit image, which is the one that runs on both kinds of Windows', () => {
  assert.equal(file.readUInt16LE(p.coff), 0x14c, 'i386, not x64');
  // IMAGE_FILE_32BIT_MACHINE is 0x100. 0x20 is LARGE_ADDRESS_AWARE, which is a different
  // promise about a 32-bit image and is correctly absent from this one.
  assert.equal(file.readUInt16LE(p.coff + 18) & 0x100, 0x100, 'and the 32-bit machine flag is set to match');
  assert.equal(file.readUInt16LE(p.coff + 18) & 0x20, 0, 'while the large-address flag is not, because nothing here handles one');
  // The reason this is a test and not a detail: 64-bit Windows runs 32-bit exes through
  // WOW64, and 32-bit Windows cannot run a 64-bit exe at all. One file covers every
  // machine the kitchen might be opened on; the other choice would not.
  assert.notEqual(file.readUInt16LE(p.coff), 0x8664, 'a 64-bit image would not run on a 32-bit machine');
});

test('no console window opens behind the browser', () => {
  assert.equal(p.subsystem, 2, 'WINDOWS_GUI, so double-clicking it shows no black window');
  assert.notEqual(p.subsystem, 3, 'WINDOWS_CUI would flash a console for the lifetime of the process');
});

test('the image claims only what it contains, which is the mistake that made the first build not start', () => {
  // This test used to assert the opposite — that the image asked for NX and a relocatable
  // base, "the two things a modern loader expects". It was wrong, and the file it described
  // did not launch. Every bit in DllCharacteristics is a promise the loader is entitled to
  // enforce, and the first build made four it could not keep. So the assertion is now that
  // the field claims one thing, and that the one thing is true.
  assert.equal(p.dllChars, 0x0400, 'NO_SEH and nothing else');
  assert.equal(p.dllChars & 0x0040, 0, 'no DYNAMIC_BASE: there is no relocation table, and the code addresses its strings and import slots absolutely');
  assert.equal(p.dllChars & 0x0100, 0, 'no NX_COMPAT: a 32-bit image needs a SafeSEH table or NO_SEH to claim DEP');
  assert.equal(p.dllChars & 0x0020, 0, 'no HIGH_ENTROPY_VA, which is defined only for 64-bit images');
  assert.equal(p.dllChars & 0x0400, 0x0400, 'NO_SEH is the one promise here, and it holds: there is no exception handling in 32 bytes');
  // The tables those claims would have needed, confirmed as absent as the claims are. If
  // somebody adds a relocation table later, claiming ASLR becomes correct again and the
  // first assertion above is the one to change — not the verifier.
  assert.equal(file.readUInt32LE(p.opt + 96 + 5 * 8 + 4), 0, 'data directory 5, the base relocation table, is empty');
  assert.equal(file.readUInt32LE(p.opt + 96 + 10 * 8 + 4), 0, 'and directory 10, the load configuration, is empty too');
});

test('it imports exactly two functions, and that is the whole of what it is able to do', () => {
  const imported = v.found.flatMap(f => f.names.map(n => `${f.dll}!${n}`)).sort();
  assert.deepEqual(imported, ['kernel32.dll!ExitProcess', 'shell32.dll!ShellExecuteA'],
    'one call to hand a URL to Windows, one call to leave');
  // This is the assertion that means something to anybody worried about what an exe from
  // the internet does. There is no file API here, no socket API, no CreateProcess, no
  // registry, no thread, no memory allocation. The image cannot read a file or open a
  // connection even if the code were changed to try, because nothing to do it with is
  // imported — and the loader resolves only what the import table names.
  for (const banned of ['CreateFileA', 'CreateFileW', 'WinExec', 'CreateProcessA', 'CreateProcessW',
    'WSAStartup', 'socket', 'InternetOpenA', 'RegOpenKeyExA', 'VirtualAlloc', 'LoadLibraryA', 'GetProcAddress']) {
    assert.ok(!imported.some(i => i.includes(banned)), `${banned} is not imported, so it cannot be called`);
  }
  assert.equal(v.found.length, 2, 'two DLLs and no more');
});

test('the code section is executable and not writable, and the data section is writable only because the loader writes it', () => {
  const text = p.secs.find(s => s.name === '.text');
  const rdata = p.secs.find(s => s.name === '.rdata');
  assert.equal(text.chars, 0x60000020, 'CNT_CODE | MEM_EXECUTE | MEM_READ');
  assert.equal(text.chars & 0x80000000, 0, 'and not writable, because nothing in this image writes to itself at run time');
  assert.equal(rdata.chars, 0xc0000040, 'CNT_INITIALIZED_DATA | MEM_READ | MEM_WRITE');
  // The writable data section is not self-modifying code and it is worth saying why: the
  // loader fills the import address table with the resolved addresses of the two functions
  // before the entry point runs, once, which is the normal shape of an imported call in any
  // PE a real compiler produces. A section that is both writable and executable would be a
  // different thing, and there is none here.
  assert.equal(rdata.chars & 0x20000000, 0, 'the writable section is not executable');
});

test('the entry point is thirty-two bytes of x86 that do one thing', () => {
  const code = file.slice(atRva(p.entry), atRva(p.entry) + 32);
  assert.deepEqual([...code].map(b => b.toString(16).padStart(2, '0')),
    ['6a', '01', '6a', '00', '6a', '00', '68', '20', '10', '40', '00', '68', '5a', '10', '40', '00',
      '6a', '00', 'ff', '15', '7f', '20', '40', '00', '6a', '00', 'ff', '15', '52', '20', '40', '00'],
    'push 1; push 0; push 0; push url; push "open"; push 0; call [ShellExecuteA]; push 0; call [ExitProcess]');
  // ShellExecuteA is stdcall, so the callee pops its own six arguments and there is no
  // `add esp, 24` afterwards. Its absence here is correct and looks like a mistake, which
  // is why it is written down.
  assert.ok(!code.includes(Buffer.from([0x83, 0xc4])), 'no stack cleanup, because stdcall cleans up for itself');
  assert.equal(code[6], 0x68, 'the two 32-bit pushes carry the two strings');
  assert.equal(code.filter(b => b === 0x6a).length, 5,
    'five 8-bit pushes: SW_SHOWNORMAL, lpDirectory, lpParameters and hwnd for the call, then the exit code');
});

test('both calls go through the address tables the headers describe', () => {
  const shell = v.found.find(f => f.dll === 'shell32.dll');
  const kern = v.found.find(f => f.dll === 'kernel32.dll');
  const code = file.slice(atRva(p.entry), atRva(p.entry) + 32);
  const targets = [];
  for (let i = 0; i < code.length - 5; i += 1) {
    if (code[i] === 0xff && code[i + 1] === 0x15) targets.push(code.subarray(i + 2, i + 6).readUInt32LE(0));
  }
  assert.equal(targets.length, 2, 'two indirect calls');
  assert.equal(targets[0] - p.imageBase, shell.iatRva, 'the first calls ShellExecuteA through its slot in the address table');
  assert.equal(targets[1] - p.imageBase, kern.iatRva, 'the second calls ExitProcess through its');
  // And the tables the code calls through are the ones the import directory points at,
  // which is the link between the code and the headers. Break either end and the loader
  // resolves nothing.
  const shellDescriptor = atRva(p.importRva + 20);   // kernel32 is descriptor 0, shell32 is 1
  const lookupRva = file.readUInt32LE(shellDescriptor);        // OriginalFirstThunk
  const addressRva = file.readUInt32LE(shellDescriptor + 16);  // FirstThunk
  assert.equal(addressRva, shell.iatRva, 'the directory points at the same address table the code calls through');
  assert.ok(atRva(addressRva) > 0, 'and that slot is inside a section, so the loader can write the resolved address into it');
  assert.equal(file.readUInt32LE(atRva(addressRva)), file.readUInt32LE(atRva(lookupRva)),
    'before the load both tables hold the RVA of the hint/name pair, and only the address table is overwritten');
});

test('it opens the deployed kitchen, at the address GitHub Pages reports for this repository', () => {
  assert.equal(v.url, SITE_URL, 'the URL in the image is the one the builder was given');
  assert.match(SITE_URL, /^https:\/\/the-creative-master\.github\.io\/BiteSizedUtilities\/$/,
    'owner and repository from the remote, over https, with the trailing slash a Pages site needs');
  // This repository hardcodes its own deployed address nowhere else, which is why the
  // constant lives in the launcher and why the test says where it was checked: the Pages
  // API reports html_url, and a cname would change it. There is no cname.
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.homepage, undefined, 'and package.json still does not carry a second copy of it to fall out of date');
});

test('two builds are the same bytes, so a committed exe can be proved rather than trusted', () => {
  const again = buildLauncher(SITE_URL).file;
  assert.deepEqual(again, file, 'nothing in the build reads the clock, the environment or a counter');
  assert.equal(file.readUInt32LE(p.coff + 4), 0, 'the timestamp is zero, which is the field that would otherwise differ');
});

test('the exe in the repository is the one this script makes', () => {
  const committed = fs.readFileSync(COMMITTED);
  assert.deepEqual(committed, file,
    'byte for byte, so what is committed has not been edited since it was built and can be rebuilt by anybody');
  assert.equal(committed.length, 1536, 'and it is the same size, which is the check a human can do by eye');
});

test('the verifier is not a formality: everything broken about a PE is found', () => {
  const text = p.secs.find(s => s.name === '.text');
  const rdata = p.secs.find(s => s.name === '.rdata');
  const urlAt = file.indexOf(Buffer.from(SITE_URL, 'latin1'));
  const verbAt = file.indexOf(Buffer.from('open\0', 'latin1'));
  const code = atRva(p.entry);

  /** @type {[string, Buffer][]} */
  const broken = [
    ['the DOS signature is not MZ', patch(0, 'XX')],
    ['e_lfanew points somewhere else', patch(60, u32(0x200))],
    ['the PE signature is wrong', patch(64, 'XX\0\0')],
    ['the machine is x64', patch(p.coff, u16(0x8664))],
    ['the optional header claims a size it does not have', patch(p.coff + 16, u16(240))],
    ['the optional header is PE32+', patch(p.opt, u16(0x20b))],
    ['the entry point is in no section', patch(p.opt + 16, u32(0x9000))],
    ['the subsystem is a console', patch(p.opt + 68, u16(3))],
    ['the data directory count is zero', patch(p.opt + 92, u32(0))],
    ['the import directory is in no section', patch(p.opt + 96 + 8, u32(0x9000))],
    ['the import directory is not a whole number of descriptors', patch(p.opt + 96 + 12, u32(23))],
    ['the import directory is all zeroes', patch(atRva(p.importRva), Buffer.alloc(60))],
    ['.text is not aligned to the section alignment', patch(text.headerAt + 12, u32(0x1001))],
    ['.rdata claims bytes past the end of the file', patch(rdata.headerAt + 20, u32(0x10000))],
    ['.text is marked writable', patch(text.headerAt + 36, u32(0xe0000020))],
    ['.rdata is not writable, so the loader could not fill the address table', patch(rdata.headerAt + 36, u32(0x40000040))],
    ['the entry point is in a section that cannot execute', patch(p.opt + 16, u32(rdata.rva))],
    ['.text lost MEM_EXECUTE, so the entry point would fault on arrival', patch(text.headerAt + 36, u32(0x40000020))],
    // The three promises the first build made and could not keep, put back one at a time.
    ['it claims ASLR with no relocation table to honour it', patch(p.opt + 70, u16(0x0440))],
    ['it claims DEP with neither SafeSEH nor NO_SEH', patch(p.opt + 70, u16(0x0100))],
    ['it claims high-entropy VA on a 32-bit image', patch(p.opt + 70, u16(0x0420))],
    ['a lookup table entry points at nothing', patch(atRva(p.importRva + 12), u32(0))],
    ['the URL is not a URL any more', patch(urlAt, 'not a url')],
    ['the verb is not "open"', patch(verbAt, 'zzzz')],
    ['the first call goes somewhere else', patch(code + 21, u32(p.imageBase + 0x2999))],
    ['the file is truncated', file.subarray(0, 700)]
  ];

  for (const [what, buf] of broken) {
    const found = verifyLauncher(buf).problems;
    assert.ok(found.length > 0, `${what}, and the verifier still called it fine`);
  }
  assert.equal(broken.length, 26, 'twenty-six ways to break it, each of them caught');
  // And the control: the same file, unbroken, is still clean. Without this the battery
  // would pass just as well if verifyLauncher reported a problem for everything.
  assert.deepEqual(verifyLauncher(file).problems, [], 'while the untouched image is still clean');
});

test('it takes no package, no compiler and no subprocess to build', () => {
  const src = fs.readFileSync('scripts/make-launcher.mjs', 'utf8');
  const imports = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.ok(imports.length > 0, 'the imports were found');
  for (const i of imports) {
    assert.ok(i.startsWith('node:'), `${i} is a Node built-in and not a package`);
  }
  // Scoped to what would actually run something, deliberately. The header comment names
  // mingw, .NET and npm in order to explain why they are not used, so grepping this file
  // for those words finds the explanation and proves nothing.
  assert.ok(!/from '(child_process|node:child_process)'/.test(src), 'no subprocess module is imported');
  assert.ok(!/\b(execSync|spawnSync|execFileSync|spawn|exec)\s*\(/.test(src), 'and nothing is shelled out to');
  assert.ok(!/\brequire\s*\(/.test(src), 'it is one module with no dynamic loading');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  for (const packager of ['pkg', 'nexe', 'electron', 'electron-packager', 'electron-builder', 'postject', 'neutralinojs', 'tauri']) {
    assert.equal(pkg.dependencies?.[packager], undefined, `${packager} is not a dependency`);
    assert.equal(pkg.devDependencies?.[packager], undefined, `${packager} is not a devDependency either`);
  }
  assert.ok(!fs.existsSync('node_modules/pkg') && !fs.existsSync('node_modules/electron'),
    'and no packager is installed to fall back on');
});

test('the script records the one run this file has had, and does not claim the fix works', () => {
  const src = fs.readFileSync('scripts/make-launcher.mjs', 'utf8');
  // This test used to pin "It has never been run", and that stopped being true the moment
  // somebody ran it and it did not launch. A caveat that outlives the fact it describes is
  // worse than no caveat, so what is pinned now is the run and what came out of it.
  assert.match(src, /it did not launch/, 'the one run this file has had, including how it went');
  assert.match(src, /claimed DYNAMIC_BASE with no base/, 'and the defect that run found');
  assert.match(src, /What has not happened is a second run/, 'the corrected file is not claimed to work');
  assert.match(src, /SmartScreen/, 'and so is the reason a person will be stopped by one');
  assert.match(src, /It is unsigned/, 'unsigned, because nothing here can sign it');
  // Pinned so the caveat cannot be quietly deleted by somebody who later finds the file
  // works. It working once on one machine is not the same fact as this one.
  assert.match(src, /only running the file can/, 'and the limit of what the structural check proves');
  // Pinned so the caveat cannot be quietly deleted by whoever finds the file works. It
  // working once on one machine is not the same fact as this one, and the first version of
  // this file was verified just as thoroughly and did not start.
  assert.match(src, /structural check in here had passed/, 'including that the checks passed it anyway');
});
