/**
 * A subset of Java, interpreted.
 *
 * This is not a JVM, not a compiler, and not a transpiler. It is a lexer, a
 * recursive-descent parser and a tree-walking interpreter for a stated slice of the
 * language, in the same category as the BASIC, Forth, Lisp and Scheme subsets this
 * kitchen already runs. The slice is written down here and in runtimes/README.md,
 * because a subset that does not say what it leaves out is a subset that will be
 * blamed for the missing half.
 *
 * Why a subset rather than the real thing: there is no Java virtual machine this
 * page can load. CheerpJ is not published to a registry this build can install from
 * (`registry.npmjs.org/cheerpj` answers "Not found"), and a runtime that cannot be
 * vendored, versioned and licensed here is a runtime this repository does not claim
 * — the same rule that kept an unprovenanced C++ interpreter off the menu, even
 * though one was sitting in runtimes/vendor/ and did run.
 *
 * IN
 *   class declarations, fields, constructors, static and instance methods
 *   public static void main(String[] args) as the entry point
 *   int, long, double, boolean, char, String, and one-dimensional arrays of them
 *   local declarations, assignment, += -= *= /= %= &= |= ^= <<=, ++ and -- both sides
 *   if/else, while, do/while, the three-part for, the enhanced for, switch with
 *     case/default and real fallthrough, break, continue, return
 *   arithmetic, comparison, logical, bitwise and shift operators, the ternary,
 *     casts between the numeric types and to String, parenthesised expressions
 *   new int[n], new int[]{...}, a[i], a.length
 *   String: length charAt indexOf substring equals equalsIgnoreCase toUpperCase
 *     toLowerCase trim isEmpty concat replace startsWith endsWith compareTo
 *     toString hashCode
 *   Math Integer Double Boolean Character, String.valueOf, String.join
 *   this, your own methods, your own constructors, static fields
 *
 * OUT — each of these produces a message naming it, rather than a wrong answer
 *   packages, imports, and any java.* type not listed above
 *   try, catch, finally, throw — so an error ends the run
 *   extends, implements, interfaces, abstract, enums, records, annotations
 *   generics, lambdas, method references, streams, varargs, byte/short/float
 *   inner and nested classes, static initialiser blocks, super, instanceof
 *   multi-dimensional arrays, printf, Scanner, threads, file and network I/O
 *
 * Deliberate divergences from javac, because guessing would be worse than saying:
 *   == on two Strings compares their text here; javac compares references. Use
 *     .equals() and the two agree.
 *   long is a JavaScript number, so beyond 2^53 it loses precision where javac
 *     would not. int is exact and wraps at 32 bits, as Java specifies.
 *   System.out.println accepts several arguments and joins them with a space.
 *     javac accepts one. This is leniency, and it cannot change an answer.
 *   A double that reaches println through a path this subset cannot type — a value
 *     carried out of an Object-ish expression, say — prints as JavaScript would.
 *     Every declared double, literal and Math result prints with its ".0".
 */

/* --------------------------------- limits --------------------------------- */

/** Steps before a runaway loop is stopped. Mirrors the other VMs in this folder. */
export const JAVA_STEP_LIMIT = 20_000_000;
/** Call frames before recursion is stopped, with the depth named in the message. */
export const JAVA_CALL_LIMIT = 800;
/** Characters of output before a program that prints forever is stopped. */
export const JAVA_OUTPUT_LIMIT = 100_000;
/** Source bytes accepted. The dispatcher checks this too; checking it here as well
 *  means the interpreter cannot be handed something the UI did not vet. */
export const JAVA_SOURCE_LIMIT = 1_000_000;
/** Largest array this subset will allocate. */
export const JAVA_ARRAY_LIMIT = 20_000_000;

/** An error carrying the line it happened on, so the message can point at it. */
export class JavaSubsetError extends Error {
  constructor(message, line = null) {
    super(line === null ? message : `${message} (line ${line})`);
    this.name = 'JavaSubsetError';
    this.line = line;
    this.stage = 'run';
  }
}

/** Thrown while parsing, so a caller can tell a bad program from a broken subset. */
export class JavaParseError extends JavaSubsetError {
  constructor(message, line = null) {
    super(message, line);
    this.name = 'JavaParseError';
    this.stage = 'parse';
  }
}

/* ---------------------------------- lexer --------------------------------- */

const KEYWORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
  'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
  'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int',
  'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public',
  'record', 'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized',
  'this', 'throw', 'throws', 'transient', 'try', 'var', 'void', 'volatile', 'while'
]);

/** Keywords this subset has not implemented. Each gets its own message, because
 *  "expected ; but found try" tells a Java programmer nothing and "this subset does
 *  not implement try/catch" tells them exactly what to do next. */
const UNSUPPORTED = {
  'try': 'try/catch/finally',
  'catch': 'try/catch/finally',
  'finally': 'try/catch/finally',
  'throw': 'throw',
  'throws': 'throws clauses',
  'import': 'import statements',
  'package': 'package declarations',
  'interface': 'interfaces',
  'extends': 'inheritance (extends)',
  'implements': 'interfaces (implements)',
  'enum': 'enums',
  'record': 'records',
  'super': 'super',
  'instanceof': 'instanceof',
  'var': 'var (write the type out)',
  'abstract': 'abstract members',
  'synchronized': 'synchronized (there are no threads here)',
  'assert': 'assert',
  'goto': 'goto (Java reserves it and does not have it either)',
  'const': 'const (Java reserves it and does not have it either)',
  'native': 'native methods',
  'volatile': 'volatile (there are no threads here)',
  'transient': 'transient (there is no serialisation here)',
  'strictfp': 'strictfp'
};

const PRIMITIVES = new Set(['int', 'long', 'double', 'boolean', 'char']);
const CLASS_MODIFIERS = ['public', 'private', 'protected', 'final', 'static'];
const MEMBER_MODIFIERS = ['public', 'private', 'protected', 'static', 'final'];
const OPERATORS_THREE = ['<<='];
const OPERATORS_TWO = ['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=',
  '%=', '&=', '|=', '^=', '<<', '>>'];
const PUNCTUATION = '+-*/%<>=!&|^~?:;,.(){}[]';

const isDigit = ch => ch >= '0' && ch <= '9';
const isIdentStart = ch => /[A-Za-z_$]/.test(ch);
const isIdentPart = ch => /[A-Za-z0-9_$]/.test(ch);

const CHAR_ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '\\': '\\', '"': '"', "'": "'", 0: '\0' };

/**
 * Turns source into tokens. Every token carries its line, because a subset a person
 * cannot put a debugger on owes them a line number.
 */
export function lexJava(src) {
  if (typeof src !== 'string') throw new JavaParseError('There is no source text to read');
  const tokens = [];
  let i = 0;
  let line = 1;
  const len = src.length;
  const push = (type, value, at = line) => tokens.push({ type, value, line: at });

  while (i < len) {
    const ch = src[i];

    if (ch === '\n') { line += 1; i += 1; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f') { i += 1; continue; }

    // A block comment has to count its own newlines or every line number after it is
    // wrong, which is the kind of bug that makes an error point at innocent code.
    if (ch === '/' && src[i + 1] === '/') {
      while (i < len && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const start = line;
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line += 1;
        i += 1;
      }
      if (i >= len) throw new JavaParseError('A block comment was never closed', start);
      i += 2;
      continue;
    }

    if (ch === '"') {
      const start = line;
      i += 1;
      let value = '';
      for (;;) {
        if (i >= len) throw new JavaParseError('A string literal was never closed', start);
        const c = src[i];
        if (c === '\n') throw new JavaParseError('A string literal ran past the end of its line', start);
        if (c === '"') { i += 1; break; }
        if (c === '\\') {
          const e = src[i + 1];
          if (!(e in CHAR_ESCAPES)) {
            throw new JavaParseError(`\\${e ?? ''} is not an escape this subset knows — \\n \\t \\r \\b \\f \\\\ \\" \\' and \\0 are`, start);
          }
          value += CHAR_ESCAPES[e];
          i += 2;
          continue;
        }
        value += c;
        i += 1;
      }
      push('string', value, start);
      continue;
    }

    if (ch === "'") {
      const start = line;
      i += 1;
      let value;
      if (src[i] === '\\') {
        const e = src[i + 1];
        if (!(e in CHAR_ESCAPES)) throw new JavaParseError(`\\${e ?? ''} is not an escape this subset knows`, start);
        value = CHAR_ESCAPES[e];
        i += 2;
      } else {
        value = src[i];
        i += 1;
      }
      if (src[i] !== "'") throw new JavaParseError('A character literal was never closed', start);
      i += 1;
      if (value.length !== 1) throw new JavaParseError('A char literal holds exactly one character', start);
      push('char', value, start);
      continue;
    }

    if (isDigit(ch) || (ch === '.' && isDigit(src[i + 1]))) {
      const start = i;
      const startLine = line;
      let isFloat = false;
      let suffix = '';
      if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        i += 2;
        while (i < len && /[0-9a-fA-F_]/.test(src[i])) i += 1;
      } else if (ch === '0' && (src[i + 1] === 'b' || src[i + 1] === 'B')) {
        i += 2;
        while (i < len && /[01_]/.test(src[i])) i += 1;
      } else {
        while (i < len && /[0-9_]/.test(src[i])) i += 1;
        if (src[i] === '.') {
          isFloat = true;
          i += 1;
          while (i < len && /[0-9_]/.test(src[i])) i += 1;
        }
        if (src[i] === 'e' || src[i] === 'E') {
          isFloat = true;
          i += 1;
          if (src[i] === '+' || src[i] === '-') i += 1;
          while (i < len && isDigit(src[i])) i += 1;
        }
      }
      if (src[i] === 'f' || src[i] === 'F' || src[i] === 'd' || src[i] === 'D') { isFloat = true; suffix = src[i]; i += 1; }
      else if (src[i] === 'L' || src[i] === 'l') { suffix = src[i]; i += 1; }
      const raw = src.slice(start, i).replace(/_/g, '');
      const digits = suffix ? raw.slice(0, -1) : raw;
      if (!digits) throw new JavaParseError('A number had no digits in it', startLine);
      const n = /^0[xX]/.test(digits) ? Number(digits)
        : /^0[bB]/.test(digits) ? parseInt(digits.slice(2), 2)
          : Number(digits);
      if (!Number.isFinite(n)) throw new JavaParseError(`"${raw}" is not a number this subset can read`, startLine);
      push(isFloat ? 'double' : (suffix === 'L' || suffix === 'l' ? 'long' : 'int'), n, startLine);
      continue;
    }

    if (isIdentStart(ch)) {
      const start = i;
      while (i < len && isIdentPart(src[i])) i += 1;
      const word = src.slice(start, i);
      if (word === 'true' || word === 'false') push('boolean', word === 'true');
      else if (word === 'null') push('null', null);
      else if (KEYWORDS.has(word)) push('keyword', word);
      else push('ident', word);
      continue;
    }

    // Longest first: >> has to be tried before > or a shift becomes two comparisons.
    // >>> is refused by name rather than read as >> and >, because a wrong parse
    // produces a wrong answer and a named refusal produces a useful one.
    const three = src.slice(i, i + 3);
    if (three === '>>>') throw new JavaParseError('>>> (unsigned right shift) is not in this subset', line);
    if (OPERATORS_THREE.includes(three)) { push('op', three); i += 3; continue; }
    const two = src.slice(i, i + 2);
    if (OPERATORS_TWO.includes(two)) { push('op', two); i += 2; continue; }
    if (PUNCTUATION.includes(ch)) { push('op', ch); i += 1; continue; }

    throw new JavaParseError(`Unexpected character "${ch}"`, line);
  }

  push('eof', null, line);
  return tokens;
}

/* --------------------------------- parser --------------------------------- */

class Parser {
  constructor(tokens) {
    this.t = tokens;
    this.p = 0;
  }

  get cur() { return this.t[this.p]; }
  get line() { return this.cur.line; }
  next() { return this.t[this.p++]; }

  is(value) {
    const c = this.cur;
    return (c.type === 'op' || c.type === 'keyword') && c.value === value;
  }

  eat(value) {
    if (!this.is(value)) this.fail(`Expected "${value}" but found ${this.describe()}`);
    return this.next();
  }
  eatIdent() {
    if (this.cur.type !== 'ident') this.fail(`Expected a name but found ${this.describe()}`);
    return this.next().value;
  }
  describe() {
    const c = this.cur;
    if (c.type === 'eof') return 'the end of the file';
    if (c.type === 'string') return 'a string literal';
    if (c.type === 'int' || c.type === 'double' || c.type === 'long') return `the number ${c.value}`;
    if (c.type === 'keyword') return `the keyword "${c.value}"`;
    return `"${c.value}"`;
  }
  fail(message) { throw new JavaParseError(message, this.line); }

  refuseUnsupported() {
    const c = this.cur;
    if (c.type === 'keyword' && UNSUPPORTED[c.value]) {
      throw new JavaParseError(`This subset does not implement ${UNSUPPORTED[c.value]}`, c.line);
    }
  }

  parseProgram() {
    const classes = [];
    while (this.cur.type !== 'eof') {
      this.refuseUnsupported();
      // Modifiers on a class are read rather than rejected, because every Java file
      // a person pastes here starts with `public class`.
      while (this.cur.type === 'keyword' && CLASS_MODIFIERS.includes(this.cur.value)) this.next();
      if (!this.is('class')) this.fail(`Expected "class" but found ${this.describe()}`);
      this.eat('class');
      classes.push(this.parseClass());
    }
    if (!classes.length) throw new JavaParseError('There is no class in this file, so there is nothing to run', 1);
    return { type: 'Program', classes };
  }

  parseClass() {
    const name = this.eatIdent();
    const classLine = this.line;
    this.refuseUnsupported();          // extends / implements
    this.eat('{');
    const fields = [];
    const methods = [];
    const constructors = [];
    while (!this.is('}')) {
      if (this.cur.type === 'eof') this.fail(`Class ${name} was never closed`);
      this.refuseUnsupported();
      const at = this.line;
      const mods = this.parseModifiers();
      if (this.is('{')) throw new JavaParseError('A static initialiser block is not in this subset', at);
      if (this.is(';')) { this.next(); continue; }

      // A constructor is the class name followed directly by "(".
      if (this.cur.type === 'ident' && this.cur.value === name && this.t[this.p + 1]?.value === '(') {
        this.next();
        constructors.push(this.parseMethodTail(null, mods, at, true, name));
        continue;
      }

      const type = this.parseType();
      const memberName = this.eatIdent();
      if (this.is('(')) {
        methods.push(this.parseMethodTail(type, mods, at, false, memberName));
      } else {
        let init = null;
        if (this.is('=')) { this.next(); init = this.parseExpression(); }
        this.eat(';');
        fields.push({ name: memberName, type, init, isStatic: mods.has('static'), isFinal: mods.has('final'), line: at });
      }
    }
    this.eat('}');
    return { type: 'Class', name, fields, methods, constructors, line: classLine };
  }

  parseModifiers() {
    const mods = new Set();
    for (;;) {
      const c = this.cur;
      if (c.type === 'keyword' && MEMBER_MODIFIERS.includes(c.value)) { mods.add(c.value); this.next(); continue; }
      break;
    }
    return mods;
  }

  /** A type: a primitive, String, or one array level of either. */
  parseType() {
    const at = this.line;
    const c = this.cur;
    let base;
    if (c.type === 'keyword' && PRIMITIVES.has(c.value)) { base = c.value; this.next(); }
    else if (c.type === 'keyword' && c.value === 'void') { base = 'void'; this.next(); }
    else if (c.type === 'ident' && c.value === 'String') { base = 'String'; this.next(); }
    else if (c.type === 'ident') { base = c.value; this.next(); }
    else if (c.type === 'keyword' && ['byte', 'short', 'float'].includes(c.value)) {
      throw new JavaParseError(`${c.value} is not in this subset — use ${c.value === 'float' ? 'double' : 'int'} instead`, at);
    } else this.fail(`Expected a type but found ${this.describe()}`);

    let dims = 0;
    while (this.is('[')) { this.eat('['); this.eat(']'); dims += 1; }
    if (dims > 1) throw new JavaParseError('This subset does not implement arrays of more than one dimension', at);
    return dims ? `${base}[]` : base;
  }

  parseMethodTail(returnType, mods, at, isConstructor, name) {
    this.eat('(');
    const params = [];
    while (!this.is(')')) {
      if (params.length) this.eat(',');
      const pAt = this.line;
      const pType = this.parseType();
      if (this.t[this.p]?.value === '.' && this.t[this.p + 1]?.value === '.' && this.t[this.p + 2]?.value === '.') {
        throw new JavaParseError(`This subset does not implement varargs (${pType}... args) — write ${pType}[] args`, pAt);
      }
      const pName = this.eatIdent();
      params.push({ name: pName, type: pType });
    }
    this.eat(')');
    this.refuseUnsupported();          // throws
    this.eat('{');
    return {
      type: isConstructor ? 'Constructor' : 'Method',
      name,
      returnType,
      params,
      body: this.parseBlockBody(),
      isStatic: mods.has('static'),
      line: at
    };
  }

  parseBlockBody() {
    const body = [];
    while (!this.is('}')) {
      if (this.cur.type === 'eof') this.fail('A block was never closed');
      body.push(this.parseStatement());
    }
    this.eat('}');
    return body;
  }

  parseStatement() {
    this.refuseUnsupported();
    const at = this.line;

    if (this.is('{')) { this.next(); return { type: 'Block', body: this.parseBlockBody(), line: at }; }
    if (this.is(';')) { this.next(); return { type: 'Empty', line: at }; }

    if (this.cur.type === 'keyword') {
      switch (this.cur.value) {
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'do': return this.parseDoWhile();
        case 'for': return this.parseFor();
        case 'switch': return this.parseSwitch();
        case 'return': {
          this.next();
          const value = this.is(';') ? null : this.parseExpression();
          this.eat(';');
          return { type: 'Return', value, line: at };
        }
        case 'break': this.next(); this.eat(';'); return { type: 'Break', line: at };
        case 'continue': this.next(); this.eat(';'); return { type: 'Continue', line: at };
        case 'int': case 'long': case 'double': case 'boolean': case 'char': case 'void':
        case 'byte': case 'short': case 'float':
          return this.parseDeclaration();
        case 'final': {
          this.next();
          const decl = this.parseDeclaration();
          decl.isFinal = true;
          return decl;
        }
        default: break;
      }
    }
    if (this.isDeclarationStart()) return this.parseDeclaration();

    const expr = this.parseExpression();
    this.eat(';');
    return { type: 'ExpressionStatement', expression: expr, line: at };
  }

  /**
   * Whether a statement begins a local declaration. `Counter c = ...` and `c = ...`
   * both start with a name, and the only thing that tells them apart is what the
   * next token is, so that is what this looks at.
   */
  isDeclarationStart() {
    const c = this.cur;
    if (c.type !== 'ident') return false;
    const n = this.t[this.p + 1];
    if (n?.value === '<') {
      throw new JavaParseError(`This subset does not implement generics, so "${c.value}<...>" cannot be declared — the note at the top of runtimes/java-subset.js lists what it does have`, c.line);
    }
    if (c.value === 'String' || n?.type === 'ident') return true;
    // `P[] ps = ...` and `Grid[] cells = ...`: a class name, empty bracket pairs,
    // then a variable name. `matrix[0] = 5` has a value between the brackets, so it
    // does not match and stays an expression.
    if (n?.value === '[') {
      let k = this.p + 1;
      while (this.t[k]?.value === '[' && this.t[k + 1]?.value === ']') k += 2;
      if (this.t[k]?.type === 'ident') return true;
    }
    return false;
  }

  parseDeclaration() {
    const at = this.line;
    const varType = this.parseType();
    const declarations = [];
    for (;;) {
      const name = this.eatIdent();
      let init = null;
      if (this.is('=')) {
        this.next();
        // `int[] a = {1, 2};` is legal Java without a `new`, and only in a
        // declaration — as an argument or a return value it is not.
        if (this.is('{') && varType.endsWith('[]')) init = this.parseBracedArray(varType.slice(0, -2), at);
        else init = this.parseExpression();
      }
      declarations.push({ name, init });
      if (this.is(',')) { this.next(); continue; }
      break;
    }
    this.eat(';');
    return { type: 'Declaration', varType, declarations, line: at };
  }

  parseBracedArray(elementType, at) {
    this.eat('{');
    const elements = [];
    while (!this.is('}')) {
      if (elements.length) this.eat(',');
      if (this.is('}')) break;           // a trailing comma is legal in Java
      elements.push(this.parseExpression());
    }
    this.eat('}');
    return { type: 'ArrayLiteral', elementType, elements, line: at };
  }

  parseIf() {
    const at = this.line;
    this.eat('if');
    this.eat('(');
    const test = this.parseExpression();
    this.eat(')');
    const then = this.parseStatement();
    let otherwise = null;
    if (this.is('else')) { this.next(); otherwise = this.parseStatement(); }
    return { type: 'If', test, then, otherwise, line: at };
  }

  parseWhile() {
    const at = this.line;
    this.eat('while');
    this.eat('(');
    const test = this.parseExpression();
    this.eat(')');
    return { type: 'While', test, body: this.parseStatement(), line: at };
  }

  parseDoWhile() {
    const at = this.line;
    this.eat('do');
    const body = this.parseStatement();
    this.eat('while');
    this.eat('(');
    const test = this.parseExpression();
    this.eat(')');
    this.eat(';');
    return { type: 'DoWhile', body, test, line: at };
  }

  parseFor() {
    const at = this.line;
    this.eat('for');
    this.eat('(');

    // The enhanced for has to be told apart from the three-part form before either
    // is parsed; the way to tell them is a colon where the three-part form has a
    // semicolon, so it is tried first and rewound.
    const save = this.p;
    const enhanced = this.tryParseEnhancedFor();
    if (enhanced) return { ...enhanced, line: at };
    this.p = save;

    let init = null;
    if (!this.is(';')) {
      const isDecl = (this.cur.type === 'keyword' && PRIMITIVES.has(this.cur.value))
        || (this.cur.type === 'ident' && this.cur.value === 'String');
      if (isDecl) init = this.parseDeclaration();
      else { const e = this.parseExpression(); this.eat(';'); init = { type: 'ExpressionStatement', expression: e, line: at }; }
    } else this.eat(';');

    const test = this.is(';') ? null : this.parseExpression();
    this.eat(';');
    const update = this.is(')') ? null : this.parseExpression();
    this.eat(')');
    return { type: 'For', init, test, update, body: this.parseStatement(), line: at };
  }

  tryParseEnhancedFor() {
    const save = this.p;
    try {
      let varType = null;
      let name = null;
      const primitive = this.cur.type === 'keyword' && PRIMITIVES.has(this.cur.value);
      const classTyped = this.cur.type === 'ident' && this.t[this.p + 1]?.type === 'ident';
      if (primitive || classTyped || (this.cur.type === 'ident' && this.cur.value === 'String')) {
        varType = this.parseType();
        name = this.eatIdent();
      } else if (this.cur.type === 'ident') {
        name = this.eatIdent();
      } else return null;
      if (!this.is(':')) return null;
      this.eat(':');
      const iterable = this.parseExpression();
      this.eat(')');
      return { type: 'ForEach', varType, name, iterable, body: this.parseStatement() };
    } catch {
      return null;
    } finally {
      if (this.p < save) this.p = save;
    }
  }

  parseSwitch() {
    const at = this.line;
    this.eat('switch');
    this.eat('(');
    const subject = this.parseExpression();
    this.eat(')');
    this.eat('{');
    const cases = [];
    let current = null;
    while (!this.is('}')) {
      if (this.cur.type === 'eof') this.fail('A switch was never closed');
      if (this.is('case')) {
        this.next();
        const value = this.parseExpression();
        this.eat(':');
        current = { value, body: [], isDefault: false };
        cases.push(current);
      } else if (this.is('default')) {
        this.next();
        this.eat(':');
        current = { value: null, body: [], isDefault: true };
        cases.push(current);
      } else {
        if (!current) this.fail('A statement in a switch has no case above it');
        current.body.push(this.parseStatement());
      }
    }
    this.eat('}');
    return { type: 'Switch', subject, cases, line: at };
  }

  /* ------------------------------ expressions ----------------------------- */

  parseExpression() { return this.parseAssignment(); }

  parseAssignment() {
    const at = this.line;
    const left = this.parseTernary();
    const c = this.cur;
    if (c.type === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<='].includes(c.value)) {
      this.next();
      return { type: 'Assign', op: c.value, target: left, value: this.parseAssignment(), line: at };
    }
    return left;
  }

  parseTernary() {
    const at = this.line;
    const test = this.parseBinary(0);
    if (this.is('?')) {
      this.next();
      const whenTrue = this.parseAssignment();
      this.eat(':');
      const whenFalse = this.parseAssignment();
      return { type: 'Ternary', test, whenTrue, whenFalse, line: at };
    }
    return test;
  }

  /** Precedence, lowest first, in the order Java has it. */
  static PRECEDENCE = [
    ['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='],
    ['<<', '>>'], ['+', '-'], ['*', '/', '%']
  ];

  parseBinary(level) {
    if (level >= Parser.PRECEDENCE.length) return this.parseUnary();
    const at = this.line;
    let left = this.parseBinary(level + 1);
    for (;;) {
      const c = this.cur;
      if (c.type !== 'op' || !Parser.PRECEDENCE[level].includes(c.value)) break;
      this.next();
      left = { type: 'Binary', op: c.value, left, right: this.parseBinary(level + 1), line: at };
    }
    return left;
  }

  parseUnary() {
    const at = this.line;
    const c = this.cur;
    if (c.type === 'op' && ['-', '+', '!', '~'].includes(c.value)) {
      this.next();
      return { type: 'Unary', op: c.value, operand: this.parseUnary(), line: at };
    }
    if (c.type === 'op' && ['++', '--'].includes(c.value)) {
      this.next();
      return { type: 'Update', op: c.value, prefix: true, target: this.parseUnary(), line: at };
    }
    if (c.type === 'op' && c.value === '(' && this.looksLikeCast()) {
      this.next();
      const castType = this.parseType();
      this.eat(')');
      return { type: 'Cast', castType, operand: this.parseUnary(), line: at };
    }
    return this.parsePostfix();
  }

  /** A cast is only taken when what follows the closing paren can start an
   *  expression, so that "(a) - b" stays a parenthesised name and a subtraction. */
  looksLikeCast() {
    let k = this.p + 1;
    const t = this.t[k];
    const primitive = t && t.type === 'keyword' && PRIMITIVES.has(t.value);
    const stringType = t && t.type === 'ident' && t.value === 'String';
    if (!primitive && !stringType) return false;
    k += 1;
    while (this.t[k] && this.t[k].type === 'op' && this.t[k].value === '[') {
      if (this.t[k + 1]?.value !== ']') return false;
      k += 2;
    }
    if (this.t[k]?.value !== ')') return false;
    const after = this.t[k + 1];
    if (!after) return false;
    return after.type === 'ident' || after.type === 'int' || after.type === 'double'
      || after.type === 'long' || after.type === 'string' || after.type === 'char'
      || after.type === 'boolean' || after.type === 'null'
      || (after.type === 'keyword' && ['this', 'new'].includes(after.value))
      || (after.type === 'op' && ['(', '-', '+', '!', '~', '++', '--'].includes(after.value));
  }

  parsePostfix() {
    let expr = this.parsePrimary();
    for (;;) {
      const at = this.line;
      if (this.is('.')) {
        this.next();
        // `length` and `class` are keywords-or-not depending on context, so a
        // keyword is accepted as a member name here rather than refused.
        const name = this.cur.type === 'keyword' ? this.next().value : this.eatIdent();
        if (this.is('(')) {
          this.next();
          const args = [];
          while (!this.is(')')) {
            if (args.length) this.eat(',');
            args.push(this.parseExpression());
          }
          this.eat(')');
          expr = { type: 'Call', object: expr, name, args, line: at };
        } else {
          expr = { type: 'Member', object: expr, name, line: at };
        }
        continue;
      }
      if (this.is('[')) {
        this.next();
        const index = this.parseExpression();
        this.eat(']');
        expr = { type: 'Index', object: expr, index, line: at };
        continue;
      }
      if (this.cur.type === 'op' && ['++', '--'].includes(this.cur.value)) {
        const op = this.next().value;
        expr = { type: 'Update', op, prefix: false, target: expr, line: at };
        continue;
      }
      break;
    }
    return expr;
  }

  parsePrimary() {
    const at = this.line;
    const c = this.cur;

    if (c.type === 'int' || c.type === 'double' || c.type === 'long') {
      this.next();
      return { type: 'Number', value: c.value, kind: c.type, line: at };
    }
    if (c.type === 'string') { this.next(); return { type: 'String', value: c.value, line: at }; }
    if (c.type === 'char') { this.next(); return { type: 'Char', value: c.value, line: at }; }
    if (c.type === 'boolean') { this.next(); return { type: 'Boolean', value: c.value, line: at }; }
    if (c.type === 'null') { this.next(); return { type: 'Null', line: at }; }
    if (c.type === 'keyword' && c.value === 'this') { this.next(); return { type: 'This', line: at }; }
    if (c.type === 'keyword' && c.value === 'new') return this.parseNew();

    if (c.type === 'ident') {
      this.next();
      if (this.is('(')) {
        this.next();
        const args = [];
        while (!this.is(')')) {
          if (args.length) this.eat(',');
          args.push(this.parseExpression());
        }
        this.eat(')');
        return { type: 'Call', object: null, name: c.value, args, line: at };
      }
      return { type: 'Name', name: c.value, line: at };
    }

    if (c.type === 'op' && c.value === '(') {
      this.next();
      const inner = this.parseExpression();
      this.eat(')');
      return inner;
    }

    this.fail(`Expected an expression but found ${this.describe()}`);
  }

  parseNew() {
    const at = this.line;
    this.eat('new');
    const typeName = this.cur.type === 'ident' ? this.eatIdent()
      : (this.cur.type === 'keyword' && PRIMITIVES.has(this.cur.value) ? this.next().value : null);
    if (!typeName) this.fail(`Expected a type after "new" but found ${this.describe()}`);

    // A dotted name here is a package, and a "<" is generics. Both are refused with
    // their own words, because "expected ( after new java" describes the parser
    // rather than the program.
    if (this.is('.')) {
      const parts = [typeName];
      while (this.is('.')) {
        this.next();
        parts.push(this.cur.type === 'ident' ? this.next().value : this.describe());
      }
      throw new JavaParseError(`This subset does not implement packages or imports, so "${parts.join('.')}" cannot be constructed — the types it has are the primitives, String, and your own classes`, at);
    }
    if (this.is('<')) {
      throw new JavaParseError(`This subset does not implement generics, so "new ${typeName}<...>" cannot be used`, at);
    }

    if (this.is('[')) {
      this.eat('[');
      if (this.is(']')) {
        this.eat(']');
        return this.parseBracedArray(typeName, at);
      }
      const size = this.parseExpression();
      this.eat(']');
      if (this.is('[')) throw new JavaParseError('This subset does not implement arrays of more than one dimension', at);
      return { type: 'ArrayNew', elementType: typeName, size, line: at };
    }

    if (this.is('(')) {
      this.eat('(');
      const args = [];
      while (!this.is(')')) {
        if (args.length) this.eat(',');
        args.push(this.parseExpression());
      }
      this.eat(')');
      return { type: 'NewObject', className: typeName, args, line: at };
    }

    this.fail(`Expected "[" or "(" after "new ${typeName}"`);
  }
}

export function parseJava(src) {
  if (typeof src !== 'string') throw new JavaParseError('There is no source to read');
  if (src.length > JAVA_SOURCE_LIMIT) {
    throw new JavaParseError(`Source is over the ${JAVA_SOURCE_LIMIT.toLocaleString('en-US')} character limit`);
  }
  return new Parser(lexJava(src)).parseProgram();
}

/* ------------------------------ static types ------------------------------ */

const STATIC_CONSTANTS = {
  Math: { PI: Math.PI, E: Math.E },
  Integer: { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648 },
  Long: { MAX_VALUE: 9007199254740991, MIN_VALUE: -9007199254740991 },
  Double: {
    MAX_VALUE: Number.MAX_VALUE, MIN_VALUE: Number.MIN_VALUE, NaN: Number.NaN,
    POSITIVE_INFINITY: Number.POSITIVE_INFINITY, NEGATIVE_INFINITY: Number.NEGATIVE_INFINITY
  }
};

/** What Math and friends hand back, so println knows whether to print "2" or "2.0".
 *  Java overloads these on argument type; this table gives the common reading and
 *  the printer falls back to the value's own shape when a type is not listed. */
const STATIC_RETURN_TYPES = {
  'Math.abs': 'number', 'Math.min': 'number', 'Math.max': 'number',
  'Math.sqrt': 'double', 'Math.cbrt': 'double', 'Math.pow': 'double',
  'Math.floor': 'double', 'Math.ceil': 'double', 'Math.rint': 'double',
  'Math.round': 'long', 'Math.sin': 'double', 'Math.cos': 'double', 'Math.tan': 'double',
  'Math.asin': 'double', 'Math.acos': 'double', 'Math.atan': 'double', 'Math.atan2': 'double',
  'Math.log': 'double', 'Math.log10': 'double', 'Math.exp': 'double', 'Math.hypot': 'double',
  'Math.signum': 'double', 'Math.random': 'double',
  'Math.PI': 'double', 'Math.E': 'double',
  'Integer.parseInt': 'int', 'Integer.valueOf': 'int', 'Integer.toString': 'String',
  'Integer.toBinaryString': 'String', 'Integer.toHexString': 'String',
  'Integer.MAX_VALUE': 'int', 'Integer.MIN_VALUE': 'int',
  'Double.parseDouble': 'double', 'Double.toString': 'String', 'Double.isNaN': 'boolean',
  'Double.MAX_VALUE': 'double', 'Double.MIN_VALUE': 'double', 'Double.NaN': 'double',
  'Double.POSITIVE_INFINITY': 'double', 'Double.NEGATIVE_INFINITY': 'double',
  'Boolean.parseBoolean': 'boolean', 'Boolean.toString': 'String',
  'Character.isDigit': 'boolean', 'Character.isLetter': 'boolean',
  'Character.isLetterOrDigit': 'boolean', 'Character.isWhitespace': 'boolean',
  'Character.toUpperCase': 'char', 'Character.toLowerCase': 'char',
  'Character.digit': 'int', 'Character.getNumericValue': 'int',
  'String.valueOf': 'String', 'String.join': 'String'
};

const STRING_METHOD_TYPES = {
  length: 'int', charAt: 'char', indexOf: 'int', substring: 'String', equals: 'boolean',
  equalsIgnoreCase: 'boolean', toUpperCase: 'String', toLowerCase: 'String', trim: 'String',
  isEmpty: 'boolean', concat: 'String', replace: 'String', startsWith: 'boolean',
  endsWith: 'boolean', compareTo: 'int', toString: 'String', hashCode: 'int'
};

/* ------------------------------- interpreter ------------------------------ */

/** int arithmetic in Java wraps at 32 bits and stays signed; JavaScript's does not.
 *  Getting this wrong is the difference between a teaching tool and a tool that
 *  quietly teaches something false. */
const toInt = n => (Number.isFinite(n) ? Math.trunc(n) | 0 : 0);
const toLong = n => (Number.isFinite(n) ? Math.trunc(n) : 0);

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal { constructor(value) { this.value = value; } }

/**
 * What a loop does with the signal its body handed back. One function rather than
 * three copies of the same if-chain, because a `break` read as "go round again" is
 * an infinite loop and the only thing standing between the two is getting this
 * classification right in every loop that exists.
 */
const LOOP_AGAIN = Symbol('again');
const LOOP_EXIT = Symbol('exit');
function loopVerdict(signal) {
  if (signal === null || signal instanceof ContinueSignal) return LOOP_AGAIN;
  if (signal instanceof BreakSignal) return LOOP_EXIT;
  return signal;                       // a ReturnSignal, or anything unforeseen
}

/** A runtime failure named the way Java names it, because a person who knows Java
 *  reads "NullPointerException" faster than any sentence this could write. */
function javaError(name, message, line) {
  const err = new JavaSubsetError(`${name}: ${message}`, line);
  err.javaException = name;
  return err;
}

function defaultValue(type) {
  if (type === 'boolean') return false;
  if (type === 'char') return '\0';
  if (type === 'int' || type === 'long' || type === 'double') return 0;
  return null;                                   // String and every array type
}

/** String.valueOf, which println and + both go through. */
export function javaStringValue(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (v instanceof String) return v.valueOf();
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return `[${v.map(javaStringValue).join(', ')}]`;
  if (v.__javaObject) return `${v.__className}@${v.__id}`;
  return String(v);
}

/** A double keeps its ".0" when whole; an int must not grow one. */
function formatDouble(v) {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Infinity';
  if (v === -Infinity) return '-Infinity';
  return Number.isInteger(v) ? `${v.toFixed(1)}` : String(v);
}

class Env {
  constructor(parent = null) {
    this.vars = new Map();
    this.parent = parent;
  }
  declare(name, slot) { this.vars.set(name, slot); }
  has(name) { return this.vars.has(name); }
  resolve(name) {
    for (let e = this; e; e = e.parent) if (e.vars.has(name)) return e;
    return null;
  }
}

/**
 * Runs a parsed program.
 *
 * `onOutput(text)` is called as text is printed, newline included for println, so a
 * caller can forward a line at a time instead of buffering a program that might
 * print forever. `input` becomes the args array, one line per argument.
 */
export function runJavaProgram(program, { onOutput = () => {}, input = '' } = {}) {
  const classes = new Map();
  for (const c of program.classes) {
    if (classes.has(c.name)) throw new JavaSubsetError(`Class ${c.name} is declared twice`, c.line);
    classes.set(c.name, c);
  }

  let steps = 0;
  let depth = 0;
  let emitted = 0;
  let objectId = 0;
  const thisStack = [];
  const staticStore = new Map();

  const tick = line => {
    if (++steps > JAVA_STEP_LIMIT) {
      throw new JavaSubsetError(`Stopped after ${JAVA_STEP_LIMIT.toLocaleString('en-US')} steps — this program does not finish`, line);
    }
  };
  const write = (text, line) => {
    emitted += text.length;
    if (emitted > JAVA_OUTPUT_LIMIT) {
      throw new JavaSubsetError(`Stopped after ${JAVA_OUTPUT_LIMIT.toLocaleString('en-US')} characters of output`, line);
    }
    if (text) onOutput(text);
  };

  const self = () => thisStack[thisStack.length - 1] ?? null;

  /* --------------------------- values and types --------------------------- */

  /** A char is a boxed one-character String, because a char and a String of length
   *  one are the same bits and different types. Boxing keeps `s + c` concatenating
   *  and `'b' - 'a'` equalling 1, which is what Java does, without a wrapper object
   *  at every arithmetic site. */
  const tagChar = ch => { const b = new String(ch); b.__isChar = true; return b; };  // eslint-disable-line no-new-wrappers
  const isChar = v => v instanceof String && v.__isChar === true;
  const unbox = v => (v instanceof String ? v.valueOf() : v);
  const charCode = v => String(unbox(v)).charCodeAt(0);

  const typeNameOf = v => {
    if (v === null || v === undefined) return 'null';
    if (isChar(v)) return 'char';
    if (typeof v === 'boolean') return 'boolean';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
    if (typeof v === 'string') return 'String';
    if (Array.isArray(v)) return `${v.__elementType ?? 'Object'}[]`;
    if (v.__javaObject) return v.__className;
    return typeof v;
  };

  const describeValue = v => {
    const text = javaStringValue(v);
    const quoted = typeof v === 'string' || v instanceof String || Array.isArray(v) || (v && v.__javaObject);
    return `${typeNameOf(v)} ${quoted ? JSON.stringify(text) : text}`;
  };

  /**
   * The static type of an expression, for the two places where Java's answer depends
   * on the type rather than the value: printing a double, and concatenating one.
   * Returns 'unknown' rather than guessing when it cannot tell.
   */
  function staticTypeOf(node, env) {
    if (!node || typeof node !== 'object') return 'unknown';
    switch (node.type) {
      case 'Number': return node.kind;
      case 'Boolean': return 'boolean';
      case 'Char': return 'char';
      case 'String': return 'String';
      case 'Null': return 'null';
      case 'Cast': return node.castType;
      case 'ArrayNew': case 'ArrayLiteral': return `${node.elementType}[]`;
      case 'NewObject': return node.className;
      case 'This': return self()?.__className ?? 'unknown';
      case 'Name': {
        const slot = env.resolve(node.name)?.vars.get(node.name);
        if (slot) return slot.type ?? 'unknown';
        const me = self();
        if (me?.__fields && node.name in me.__fields) return me.__fields[node.name].type;
        if (me?.__staticFields && node.name in me.__staticFields) return me.__staticTypes?.[node.name] ?? 'unknown';
        for (const cls of classes.values()) {
          const store = staticFieldsOf(cls);
          if (node.name in store.fields) return store.types[node.name] ?? 'unknown';
        }
        return 'unknown';
      }
      case 'Index': {
        const t = staticTypeOf(node.object, env);
        return t.endsWith('[]') ? t.slice(0, -2) : 'unknown';
      }
      case 'Member': {
        if (node.object.type === 'Name') {
          const key = `${node.object.name}.${node.name}`;
          if (key in STATIC_RETURN_TYPES) return STATIC_RETURN_TYPES[key];
          if (classes.has(node.object.name)) {
            const store = staticFieldsOf(classes.get(node.object.name));
            if (node.name in store.fields) return store.types[node.name] ?? 'unknown';
          }
        }
        if (node.name === 'length') {
          const t = staticTypeOf(node.object, env);
          if (t === 'String' || t.endsWith('[]')) return 'int';
        }
        const ownerType = staticTypeOf(node.object, env);
        const cls = classes.get(ownerType);
        const field = cls?.fields.find(f => f.name === node.name);
        return field ? field.type : 'unknown';
      }
      case 'Call': {
        if (node.object?.type === 'Name') {
          const key = `${node.object.name}.${node.name}`;
          if (key in STATIC_RETURN_TYPES) return STATIC_RETURN_TYPES[key];
        }
        if (node.object === null) {
          const cls = self() ? classes.get(self().__className) : program.classes[0];
          return cls?.methods.find(m => m.name === node.name)?.returnType ?? 'unknown';
        }
        const ownerType = staticTypeOf(node.object, env);
        if (ownerType === 'String') return STRING_METHOD_TYPES[node.name] ?? 'unknown';
        if (ownerType.endsWith('[]') && node.name === 'clone') return ownerType;
        const cls = classes.get(ownerType);
        return cls?.methods.find(m => m.name === node.name)?.returnType ?? 'unknown';
      }
      case 'Binary': {
        if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(node.op)) return 'boolean';
        if (node.op === '+') {
          const l = staticTypeOf(node.left, env);
          const r = staticTypeOf(node.right, env);
          if (l === 'String' || r === 'String') return 'String';
        }
        const l = staticTypeOf(node.left, env);
        const r = staticTypeOf(node.right, env);
        // & | and ^ are boolean operators in Java when both sides are boolean, and
        // bitwise ones otherwise. Reading them as int always makes `true ^ false`
        // print 0, which is wrong in the one language this is standing in for.
        if (['&', '|', '^'].includes(node.op) && l === 'boolean' && r === 'boolean') return 'boolean';
        if (l === 'double' || r === 'double') return 'double';
        if (l === 'long' || r === 'long') return 'long';
        if (['&', '|', '^', '<<', '>>'].includes(node.op)) return 'int';
        if (l === 'int' || r === 'int' || l === 'char' || r === 'char') return 'int';
        return 'unknown';
      }
      case 'Unary':
        if (node.op === '!') return 'boolean';
        if (node.op === '~') return 'int';
        return staticTypeOf(node.operand, env);
      case 'Ternary': {
        const a = staticTypeOf(node.whenTrue, env);
        const b = staticTypeOf(node.whenFalse, env);
        if (a === b) return a;
        if ((a === 'double' || b === 'double') && (a === 'int' || a === 'long' || a === 'char' || a === 'double')
          && (b === 'int' || b === 'long' || b === 'char' || b === 'double')) return 'double';
        return 'unknown';
      }
      default: return 'unknown';
    }
  }

  /** Numeric promotion: if either side is a double the result is a double, else an
   *  int that wraps at 32 bits. */
  function numeric(a, b, aKind, bKind, op, line) {
    const isDouble = aKind === 'double' || bKind === 'double';
    const isLong = !isDouble && (aKind === 'long' || bKind === 'long');
    const x = aKind === 'char' ? charCode(a) : a;
    const y = bKind === 'char' ? charCode(b) : b;
    let r;
    switch (op) {
      case '+': r = x + y; break;
      case '-': r = x - y; break;
      case '*': r = x * y; break;
      case '/':
        if (isDouble) { r = x / y; break; }
        if (y === 0) throw javaError('ArithmeticException', '/ by zero', line);
        r = Math.trunc(x / y);
        break;
      case '%':
        if (isDouble) { r = x % y; break; }
        if (y === 0) throw javaError('ArithmeticException', '/ by zero', line);
        r = x % y;                 // Java's % takes the sign of the dividend, as JS does
        break;
      case '&': r = x & y; break;
      case '|': r = x | y; break;
      case '^': r = x ^ y; break;
      case '<<': r = x << (y & 31); break;
      case '>>': r = x >> (y & 31); break;
      default: throw new JavaSubsetError(`"${op}" is not an arithmetic operator`, line);
    }
    if (isDouble) return { value: r, kind: 'double' };
    if (isLong) return { value: toLong(r), kind: 'long' };
    return { value: toInt(r), kind: 'int' };
  }

  const kindOfValue = v => (isChar(v) ? 'char' : typeof v === 'number' ? (Number.isInteger(v) ? 'int' : 'double') : 'value');

  /** The kind to do arithmetic in: the declared type when there is one, because a
   *  double holding a whole number is still a double. */
  function arithmeticKind(node, value, env) {
    const t = staticTypeOf(node, env);
    if (t === 'double' || t === 'long' || t === 'int') return t;
    return kindOfValue(value);
  }

  /* ------------------------------ statements ----------------------------- */

  function runBlock(body, env) {
    for (const st of body) {
      const signal = runStatement(st, env);
      if (signal) return signal;
    }
    return null;
  }

  function runStatement(st, env) {
    tick(st.line);
    switch (st.type) {
      case 'Empty': return null;
      case 'Block': return runBlock(st.body, new Env(env));

      case 'Declaration': {
        for (const d of st.declarations) {
          const fromType = d.init ? staticTypeOf(d.init, env) : st.varType;
          const raw = d.init ? evaluate(d.init, env) : defaultValue(st.varType, d.name, st.line);
          for (let scope = env; scope; scope = scope.parent) {
            if (scope.has(d.name)) {
              throw new JavaSubsetError(`"${d.name}" is already declared ${scope === env ? 'in this scope' : 'in an enclosing scope'}, and Java does not let a local shadow a local`, st.line);
            }
          }
          env.declare(d.name, { value: coerce(raw, fromType, st.varType, st.line), type: st.varType, isFinal: st.isFinal === true });
        }
        return null;
      }

      case 'ExpressionStatement': evaluate(st.expression, env); return null;

      case 'If': {
        if (truthy(evaluate(st.test, env), st.line)) return runStatement(st.then, env);
        return st.otherwise ? runStatement(st.otherwise, env) : null;
      }

      case 'While': {
        for (;;) {
          tick(st.line);
          if (!truthy(evaluate(st.test, env), st.line)) return null;
          const verdict = loopVerdict(runStatement(st.body, env));
          if (verdict === LOOP_EXIT) return null;
          if (verdict !== LOOP_AGAIN) return verdict;
        }
      }

      case 'DoWhile': {
        for (;;) {
          tick(st.line);
          const verdict = loopVerdict(runStatement(st.body, env));
          if (verdict === LOOP_EXIT) return null;
          if (verdict !== LOOP_AGAIN) return verdict;
          if (!truthy(evaluate(st.test, env), st.line)) return null;
        }
      }

      case 'For': {
        const scope = new Env(env);
        if (st.init) {
          const s = runStatement(st.init, scope);
          if (s) return s;
        }
        for (;;) {
          tick(st.line);
          if (st.test && !truthy(evaluate(st.test, scope), st.line)) return null;
          const verdict = loopVerdict(runStatement(st.body, scope));
          if (verdict === LOOP_EXIT) return null;
          if (verdict !== LOOP_AGAIN) return verdict;
          if (st.update) evaluate(st.update, scope);
        }
      }

      case 'ForEach': {
        const items = unbox(evaluate(st.iterable, env));
        if (items === null || items === undefined) {
          throw javaError('NullPointerException', 'Cannot read from null in a for-each loop', st.line);
        }
        if (typeof items === 'string') {
          throw new JavaSubsetError('A for-each over a String is not Java either — use an indexed for with .charAt(i)', st.line);
        }
        if (!Array.isArray(items)) {
          throw new JavaSubsetError(`A for-each needs an array, and this was ${typeNameOf(items)}`, st.line);
        }
        const scope = new Env(env);
        scope.declare(st.name, { value: null, type: st.varType ?? 'unknown' });
        for (const item of items) {
          tick(st.line);
          scope.vars.get(st.name).value = item;
          const verdict = loopVerdict(runStatement(st.body, scope));
          if (verdict === LOOP_EXIT) return null;
          if (verdict !== LOOP_AGAIN) return verdict;
        }
        return null;
      }

      case 'Switch': {
        const subject = evaluate(st.subject, env);
        let matched = false;
        let defaultCase = null;
        for (const c of st.cases) {
          if (c.isDefault) { defaultCase = c; continue; }
          if (!matched && switchEqual(subject, evaluate(c.value, env), st.line)) matched = true;
          if (!matched) continue;
          const signal = runBlock(c.body, env);
          if (signal instanceof BreakSignal) return null;
          if (signal) return signal;
          // No break: fall through into the next case, which is what Java does and
          // what surprises everybody once. Implemented rather than refused, because
          // a subset that quietly inserted breaks would be wrong on exactly the
          // programs that exist to teach switch.
        }
        if (!matched && defaultCase) {
          const signal = runBlock(defaultCase.body, env);
          if (signal instanceof BreakSignal) return null;
          if (signal) return signal;
        }
        return null;
      }

      case 'Return': return new ReturnSignal(st.value ? evaluate(st.value, env) : null);
      case 'Break': return new BreakSignal();
      case 'Continue': return new ContinueSignal();

      default: throw new JavaSubsetError(`This subset cannot run a "${st.type}" statement`, st.line);
    }
  }

  function switchEqual(a, b, line) {
    const x = isChar(a) ? charCode(a) : unbox(a);
    const y = isChar(b) ? charCode(b) : unbox(b);
    if (x === null || y === null) return x === y;
    if (typeof x === 'number' && typeof y === 'number') return x === y;
    if (typeof x === 'string' && typeof y === 'string') return x === y;
    if (typeof x === 'boolean' && typeof y === 'boolean') return x === y;
    throw new JavaSubsetError(`A switch cannot compare ${typeNameOf(a)} with ${typeNameOf(b)}`, line);
  }

  function truthy(v, line) {
    if (typeof v === 'boolean') return v;
    if (v === null || v === undefined) throw javaError('NullPointerException', 'A condition was null', line);
    throw new JavaSubsetError(`A condition has to be a boolean, and this was ${describeValue(v)}`, line);
  }

  /* --------------------------- assignment typing -------------------------- */

  /**
   * Assignment and declaration coercion. An int going into a double widens; a double
   * going into an int is refused rather than truncated, because javac refuses it too
   * and a subset that quietly truncates teaches something false about the language
   * it stands in for.
   */
  function coerce(value, fromType, toType, line) {
    const v = unbox(value);
    if (toType === 'unknown' || toType === 'auto' || toType === 'void') return v;
    if (toType === 'double') {
      if (typeof v === 'number' || isChar(value)) return isChar(value) ? charCode(value) : v;
      if (typeof v === 'boolean') throw new JavaSubsetError('A boolean cannot become a double', line);
      if (v === null) throw javaError('NullPointerException', 'null cannot become a double', line);
      throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a double`, line);
    }
    if (toType === 'long') {
      if (typeof v === 'number') return toLong(v);
      if (isChar(value)) return charCode(value);
      throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a long`, line);
    }
    if (toType === 'int') {
      if (isChar(value)) return charCode(value);
      if (typeof v === 'number') {
        if (fromType === 'double') {
          throw new JavaSubsetError('A double cannot go into an int without a cast — javac refuses this too', line);
        }
        if (!Number.isInteger(v)) {
          throw new JavaSubsetError(`Cannot put ${v} into an int without a cast — javac refuses this too`, line);
        }
        return toInt(v);
      }
      if (typeof v === 'boolean') throw new JavaSubsetError('A boolean cannot go into an int — Java has no truthy numbers', line);
      throw new JavaSubsetError(`Cannot put ${describeValue(value)} into an int`, line);
    }
    if (toType === 'boolean') {
      if (typeof v === 'boolean') return v;
      throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a boolean`, line);
    }
    if (toType === 'char') {
      // Returning the boxed value rather than its text is the whole point: an
      // untagged one-character string is indistinguishable from a String, and then
      // `switch (c)`, `c.length()` and `'b' - 'a'` all answer as if it were text.
      if (isChar(value)) return value;
      if (typeof v === 'number') {
        if (fromType === 'int' || fromType === 'long') {
          throw new JavaSubsetError('An int cannot go into a char without a cast — javac refuses this too', line);
        }
        return tagChar(String.fromCharCode(toInt(v) & 0xffff));
      }
      if (typeof v === 'string' && v.length === 1) return tagChar(v);
      throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a char`, line);
    }
    if (toType === 'String') {
      if (v === null) return null;
      if (isChar(value)) throw new JavaSubsetError('A char is not a String in Java — use String.valueOf(c)', line);
      if (typeof v === 'string') return v;
      throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a String — use String.valueOf(...)`, line);
    }
    if (toType.endsWith('[]')) {
      const element = toType.slice(0, -2);
      if (v === null) return null;
      if (!Array.isArray(v)) throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a ${toType}`, line);
      if (v.__elementType && v.__elementType !== element) {
        throw new JavaSubsetError(`A ${v.__elementType}[] is not a ${toType}`, line);
      }
      return v;
    }
    // A class type.
    if (v === null) return null;
    if (!v || !v.__javaObject) throw new JavaSubsetError(`Cannot put ${describeValue(value)} into a ${toType}`, line);
    if (v.__className !== toType) throw new JavaSubsetError(`A ${v.__className} is not a ${toType} — this subset has no inheritance`, line);
    return v;
  }

  /* ------------------------------ expressions ---------------------------- */

  function evaluate(node, env) {
    tick(node.line);
    switch (node.type) {
      case 'Number': return node.value;
      case 'Boolean': return node.value;
      case 'Null': return null;
      case 'String': return node.value;
      case 'Char': return tagChar(node.value);
      case 'Name': return readName(node.name, env, node.line);
      case 'This': {
        const me = self();
        if (!me) throw new JavaSubsetError('"this" only means something inside an instance method or constructor', node.line);
        return me;
      }
      case 'Assign': return doAssign(node, env);
      case 'Update': return doUpdate(node, env);
      case 'Binary': return doBinary(node, env);
      case 'Unary': return doUnary(node, env);
      case 'Ternary':
        return truthy(evaluate(node.test, env), node.line)
          ? evaluate(node.whenTrue, env) : evaluate(node.whenFalse, env);
      case 'Cast': return doCast(node, env);
      case 'Index': return doIndex(node, env, false).get();
      case 'Member': return doMember(node, env);
      case 'Call': return doCall(node, env);
      case 'ArrayNew': return doArrayNew(node, env);
      case 'ArrayLiteral': return doArrayLiteral(node, env);
      case 'NewObject': return doNewObject(node, env);
      default: throw new JavaSubsetError(`This subset cannot evaluate "${node.type}"`, node.line);
    }
  }

  function staticFieldsOf(cls) {
    if (!staticStore.has(cls)) {
      const fields = {};
      const types = {};
      const scope = new Env(null);
      for (const f of cls.fields) {
        if (!f.isStatic) continue;
        const fromType = f.init ? staticTypeOf(f.init, scope) : f.type;
        fields[f.name] = f.init
          ? coerce(evaluate(f.init, scope), fromType, f.type, f.line)
          : coerce(defaultValue(f.type), f.type, f.type, f.line);
        types[f.name] = f.type;
      }
      staticStore.set(cls, { fields, types });
    }
    return staticStore.get(cls);
  }

  function readName(name, env, line) {
    const holder = env.resolve(name);
    if (holder) return holder.vars.get(name).value;
    const me = self();
    if (me?.__fields && name in me.__fields) return me.__fields[name].value;
    if (me?.__staticFields && name in me.__staticFields) return me.__staticFields[name];
    // A static field read without its class name, from any class in the file.
    for (const cls of classes.values()) {
      const store = staticFieldsOf(cls);
      if (name in store.fields) return store.fields[name];
    }
    throw new JavaSubsetError(`"${name}" is not declared`, line);
  }

  function targetSlot(node, env) {
    if (node.type === 'Name') {
      const holder = env.resolve(node.name);
      if (holder) {
        const slot = holder.vars.get(node.name);
        if (slot.isFinal) throw new JavaSubsetError(`"${node.name}" is final and cannot be assigned to`, node.line);
        return { get: () => slot.value, set: v => { slot.value = v; }, type: slot.type };
      }
      const me = self();
      if (me?.__fields && node.name in me.__fields) {
        const slot = me.__fields[node.name];
        return { get: () => slot.value, set: v => { slot.value = v; }, type: slot.type };
      }
      if (me?.__staticFields && node.name in me.__staticFields) {
        return { get: () => me.__staticFields[node.name], set: v => { me.__staticFields[node.name] = v; }, type: me.__staticTypes?.[node.name] };
      }
      for (const cls of classes.values()) {
        const store = staticFieldsOf(cls);
        if (node.name in store.fields) {
          return { get: () => store.fields[node.name], set: v => { store.fields[node.name] = v; }, type: store.types[node.name] };
        }
      }
      throw new JavaSubsetError(`"${node.name}" is not declared`, node.line);
    }
    if (node.type === 'Member') {
      if (node.object.type === 'Name' && classes.has(node.object.name)) {
        const store = staticFieldsOf(classes.get(node.object.name));
        if (node.name in store.fields) {
          return { get: () => store.fields[node.name], set: v => { store.fields[node.name] = v; }, type: store.types[node.name] };
        }
      }
      const object = unbox(evaluate(node.object, env));
      return fieldSlot(object, node.name, node.line);
    }
    if (node.type === 'Index') return doIndex(node, env, true);
    throw new JavaSubsetError('That is not something a value can be assigned to', node.line);
  }

  function doAssign(node, env) {
    const slot = targetSlot(node.target, env);
    const right = evaluate(node.value, env);
    const fromType = staticTypeOf(node.value, env);
    let value = right;
    if (node.op !== '=') value = combine(node.op.slice(0, -1), slot.get(), right, node.line);
    const stored = coerce(value, node.op === '=' ? fromType : kindOfValue(unbox(value)), slot.type ?? 'unknown', node.line);
    slot.set(stored);
    return unbox(stored);
  }

  function doUpdate(node, env) {
    const slot = targetSlot(node.target, env);
    const current = slot.get();
    if (typeof current !== 'number' && !isChar(current)) {
      throw new JavaSubsetError(`${node.op} needs a number or a char, and this was ${typeNameOf(current)}`, node.line);
    }
    const base = isChar(current) ? charCode(current) : current;
    const next = node.op === '++' ? base + 1 : base - 1;
    const stored = slot.type === 'char' ? String.fromCharCode(toInt(next) & 0xffff)
      : slot.type === 'double' ? next
        : slot.type === 'long' ? toLong(next) : toInt(next);
    slot.set(stored);
    if (node.prefix) return unbox(stored);
    return isChar(current) ? tagChar(String.fromCharCode(base)) : base;
  }

  function combine(op, a, b, line) {
    const x = unbox(a);
    const y = unbox(b);
    const aK = kindOfValue(a);
    const bK = kindOfValue(b);
    if (op === '+') {
      if (typeof x === 'string' || typeof y === 'string') return javaStringValue(a) + javaStringValue(b);
    }
    if (typeof x === 'boolean' && typeof y === 'boolean') {
      if (op === '&') return x && y;
      if (op === '|') return x || y;
      if (op === '^') return x !== y;
      throw new JavaSubsetError(`"${op}=" is not defined for boolean`, line);
    }
    if (typeof x !== 'number' || typeof y !== 'number') {
      throw new JavaSubsetError(`"${op}=" cannot combine ${typeNameOf(x)} with ${typeNameOf(y)}`, line);
    }
    if (['&', '|', '^', '<<', '>>'].includes(op)) return numeric(x, y, aK, bK, op, line).value;
    if (aK === 'double' || bK === 'double' || !Number.isInteger(x) || !Number.isInteger(y)) {
      return numeric(x, y, aK === 'int' && !Number.isInteger(x) ? 'double' : aK, bK === 'int' && !Number.isInteger(y) ? 'double' : bK, op, line).value;
    }
    return numeric(x, y, aK, bK, op, line).value;
  }

  function doBinary(node, env) {
    const op = node.op;

    // && and || short-circuit, so their right side must not be evaluated first.
    if (op === '&&') {
      if (!truthy(evaluate(node.left, env), node.line)) return false;
      return truthy(evaluate(node.right, env), node.line);
    }
    if (op === '||') {
      if (truthy(evaluate(node.left, env), node.line)) return true;
      return truthy(evaluate(node.right, env), node.line);
    }

    const aRaw = evaluate(node.left, env);
    const bRaw = evaluate(node.right, env);

    if (op === '==' || op === '!=') {
      const eq = valuesEqual(aRaw, bRaw, node.line);
      return op === '==' ? eq : !eq;
    }

    const aChar = isChar(aRaw);
    const bChar = isChar(bRaw);
    const a = unbox(aRaw);
    const b = unbox(bRaw);
    // 10.0 / 4 is 2.5 in Java and 10 / 4 is 2, and the two are the same number to
    // JavaScript. Only the static type can tell them apart, so that is what decides
    // the arithmetic kind; the value is the fallback for the paths that have no type.
    const aKind = arithmeticKind(node.left, aRaw, env);
    const bKind = arithmeticKind(node.right, bRaw, env);

    // + on a String concatenates, converting the other side with String.valueOf —
    // including null, which becomes "null". A char is a String by representation but
    // a number by arithmetic, so it is checked first.
    if (op === '+' && !aChar && !bChar && (typeof a === 'string' || typeof b === 'string')) {
      return formatForPrint(aRaw, arithmeticKind(node.left, aRaw, env))
        + formatForPrint(bRaw, arithmeticKind(node.right, bRaw, env));
    }

    if (['<', '>', '<=', '>='].includes(op)) {
      const x = aChar ? charCode(aRaw) : a;
      const y = bChar ? charCode(bRaw) : b;
      if (typeof x === 'string' || typeof y === 'string') {
        throw new JavaSubsetError(`"${op}" does not compare Strings in Java — use .compareTo(), which this subset has`, node.line);
      }
      if (typeof x !== 'number' || typeof y !== 'number') {
        throw new JavaSubsetError(`"${op}" needs two numbers, and got ${typeNameOf(aRaw)} and ${typeNameOf(bRaw)}`, node.line);
      }
      return op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y;
    }

    if (typeof a === 'boolean' || typeof b === 'boolean') {
      if (typeof a === 'boolean' && typeof b === 'boolean') {
        if (op === '&') return a && b;
        if (op === '|') return a || b;
        if (op === '^') return a !== b;
      }
      throw new JavaSubsetError(`"${op}" is not defined for ${typeof a === 'boolean' && typeof b !== 'boolean' ? `a boolean and a ${typeNameOf(bRaw)}` : `a ${typeNameOf(aRaw)} and a boolean`} — Java has no truthy numbers`, node.line);
    }

    if ((typeof a !== 'number' && !aChar) || (typeof b !== 'number' && !bChar)) {
      if (op === '+') return javaStringValue(aRaw) + javaStringValue(bRaw);
      throw new JavaSubsetError(`"${op}" needs two numbers, and got ${typeNameOf(aRaw)} and ${typeNameOf(bRaw)}`, node.line);
    }
    if (aChar || bChar) {
      // Already decoded to a code point, so the kind handed to numeric is 'int' —
      // which is also what Java does, since char arithmetic promotes to int. Passing
      // 'char' here would make numeric decode the number a second time and read "98"
      // as the character '9'.
      return numeric(aChar ? charCode(aRaw) : a, bChar ? charCode(bRaw) : b,
        aChar ? 'int' : aKind, bChar ? 'int' : bKind, op, node.line).value;
    }

    return numeric(a, b, aChar ? 'char' : aKind, bChar ? 'char' : bKind, op, node.line).value;
  }

  function valuesEqual(a, b, line) {
    const x = isChar(a) ? charCode(a) : unbox(a);
    const y = isChar(b) ? charCode(b) : unbox(b);
    if (x === null || y === null) return x === y;
    if (typeof x === 'number' && typeof y === 'number') return x === y;
    if (typeof x === 'boolean' && typeof y === 'boolean') return x === y;
    if (typeof x === 'string' && typeof y === 'string') {
      // Documented divergence: javac compares String references with ==. This
      // compares text, and .equals() is here for the case where the two agree.
      return x === y;
    }
    if (typeof x === 'string' || typeof y === 'string') {
      throw new JavaSubsetError(`Cannot compare ${typeNameOf(a)} with ${typeNameOf(b)}`, line);
    }
    return x === y;                                  // arrays and objects: identity, as javac
  }

  function doUnary(node, env) {
    const raw = evaluate(node.operand, env);
    const v = unbox(raw);
    switch (node.op) {
      case '+':
        if (isChar(raw)) return charCode(raw);
        if (typeof v !== 'number') throw new JavaSubsetError(`Unary "+" needs a number, and this was ${typeNameOf(raw)}`, node.line);
        return v;
      case '-':
        if (isChar(raw)) return toInt(-charCode(raw));
        if (typeof v !== 'number') throw new JavaSubsetError(`Unary "-" needs a number, and this was ${typeNameOf(raw)}`, node.line);
        return kindOfValue(v) === 'double' ? -v : toInt(-v);
      case '!':
        if (typeof v !== 'boolean') throw new JavaSubsetError(`"!" needs a boolean, and this was ${typeNameOf(raw)}`, node.line);
        return !v;
      case '~':
        if (typeof v !== 'number') throw new JavaSubsetError(`"~" needs an integer, and this was ${typeNameOf(raw)}`, node.line);
        return ~toInt(v);
      default: throw new JavaSubsetError(`"${node.op}" is not a unary operator this subset has`, node.line);
    }
  }

  function doCast(node, env) {
    const raw = evaluate(node.operand, env);
    const v = unbox(raw);
    const t = node.castType;
    if (t === 'int') {
      if (isChar(raw)) return charCode(raw);
      if (typeof v === 'number') return toInt(v);
      if (typeof v === 'boolean') throw new JavaSubsetError('A boolean cannot be cast to int — Java has no truthy numbers', node.line);
      throw new JavaSubsetError(`Cannot cast ${typeNameOf(raw)} to int`, node.line);
    }
    if (t === 'long') {
      if (isChar(raw)) return charCode(raw);
      if (typeof v === 'number') return toLong(v);
      throw new JavaSubsetError(`Cannot cast ${typeNameOf(raw)} to long`, node.line);
    }
    if (t === 'double') {
      if (isChar(raw)) return charCode(raw);
      if (typeof v === 'number') return v;
      if (typeof v === 'boolean') throw new JavaSubsetError('A boolean cannot be cast to double', node.line);
      throw new JavaSubsetError(`Cannot cast ${typeNameOf(raw)} to double`, node.line);
    }
    if (t === 'char') {
      if (isChar(raw)) return raw;
      if (typeof v === 'number') return tagChar(String.fromCharCode(toInt(v) & 0xffff));
      if (typeof v === 'string' && v.length === 1) return tagChar(v);
      throw new JavaSubsetError(`Cannot cast ${typeNameOf(raw)} to char`, node.line);
    }
    if (t === 'boolean') {
      if (typeof v === 'boolean') return v;
      throw new JavaSubsetError('Only a boolean can be cast to boolean — Java has no truthy numbers', node.line);
    }
    if (t === 'String') {
      if (v === null) return null;
      return javaStringValue(raw);
    }
    if (t.endsWith('[]')) {
      if (v === null) return null;
      if (Array.isArray(v)) return v;
      throw new JavaSubsetError(`Cannot cast ${typeNameOf(raw)} to ${t}`, node.line);
    }
    if (v === null) return null;
    if (v?.__javaObject && v.__className === t) return v;
    throw new JavaSubsetError(`Cannot cast ${typeNameOf(raw)} to ${t} — this subset has no inheritance`, node.line);
  }

  function doIndex(node, env, forAssign) {
    const array = unbox(evaluate(node.object, env));
    const indexRaw = evaluate(node.index, env);
    const index = isChar(indexRaw) ? charCode(indexRaw) : unbox(indexRaw);
    if (array === null || array === undefined) throw javaError('NullPointerException', 'Cannot index into null', node.line);
    if (typeof array === 'string') {
      throw new JavaSubsetError('A String cannot be indexed with [i] in Java — use .charAt(i)', node.line);
    }
    if (!Array.isArray(array)) {
      throw new JavaSubsetError(`Cannot index into ${typeNameOf(array)} — only arrays take [i] here`, node.line);
    }
    if (typeof index !== 'number' || !Number.isInteger(index)) {
      throw new JavaSubsetError(`An array index has to be an integer, and this was ${javaStringValue(indexRaw)}`, node.line);
    }
    if (index < 0 || index >= array.length) {
      throw javaError('ArrayIndexOutOfBoundsException', `Index ${index} is out of bounds for length ${array.length}`, node.line);
    }
    if (!forAssign) return { get: () => array[index] };
    return { get: () => array[index], set: v => { array[index] = v; }, type: array.__elementType ?? null };
  }

  function doArrayNew(node, env) {
    const sizeRaw = evaluate(node.size, env);
    const size = isChar(sizeRaw) ? charCode(sizeRaw) : unbox(sizeRaw);
    if (typeof size !== 'number' || !Number.isInteger(size)) {
      throw new JavaSubsetError(`An array size has to be an integer, and this was ${javaStringValue(sizeRaw)}`, node.line);
    }
    if (size < 0) throw javaError('NegativeArraySizeException', `Cannot make an array of ${size}`, node.line);
    if (size > JAVA_ARRAY_LIMIT) {
      throw new JavaSubsetError(`An array of ${size.toLocaleString('en-US')} is bigger than the ${JAVA_ARRAY_LIMIT.toLocaleString('en-US')} this subset will allocate`, node.line);
    }
    const element = defaultValue(node.elementType);
    const arr = new Array(size).fill(node.elementType === 'char' ? tagChar(element) : element);
    arr.__elementType = node.elementType;
    return arr;
  }

  function doArrayLiteral(node, env) {
    const arr = node.elements.map(e => unbox(evaluate(e, env)));
    arr.__elementType = node.elementType;
    return arr;
  }

  /* -------------------------------- objects ------------------------------- */

  function fieldSlot(object, name, line) {
    if (object === null || object === undefined) throw javaError('NullPointerException', `Cannot read "${name}" of null`, line);
    if (Array.isArray(object) && name === 'length') {
      return {
        get: () => object.length,
        set: () => { throw new JavaSubsetError('An array length cannot be assigned to', line); },
        type: 'int'
      };
    }
    if (object.__javaObject) {
      if (object.__fields && name in object.__fields) {
        const slot = object.__fields[name];
        return { get: () => slot.value, set: v => { slot.value = v; }, type: slot.type };
      }
      if (object.__staticFields && name in object.__staticFields) {
        const cls = classes.get(object.__className);
        const store = cls ? staticFieldsOf(cls) : null;
        return {
          get: () => object.__staticFields[name],
          set: v => { object.__staticFields[name] = v; },
          type: store?.types[name] ?? null
        };
      }
    }
    if (typeof object === 'string') {
      throw new JavaSubsetError(`A String has no field called "${name}" — .length is a method here, so it takes ()`, line);
    }
    throw new JavaSubsetError(`"${name}" is not a field of ${typeNameOf(object)}`, line);
  }

  function doMember(node, env) {
    // A static constant read through a class name has to be settled before the name
    // is evaluated, because "Math" is not a variable and evaluating it would throw.
    if (node.object.type === 'Name') {
      const holder = STATIC_CONSTANTS[node.object.name];
      if (holder && node.name in holder) return holder[node.name];
      if (classes.has(node.object.name)) {
        const store = staticFieldsOf(classes.get(node.object.name));
        if (node.name in store.fields) return store.fields[node.name];
        throw new JavaSubsetError(`${node.object.name} has no static field called "${node.name}"`, node.line);
      }
    }
    const object = unbox(evaluate(node.object, env));
    if (Array.isArray(object) && node.name === 'length') return object.length;
    return fieldSlot(object, node.name, node.line).get();
  }

  function doNewObject(node, env) {
    const cls = classes.get(node.className);
    if (!cls) {
      if (node.className === 'String') {
        throw new JavaSubsetError('new String(...) is not in this subset — write the text in quotes', node.line);
      }
      throw new JavaSubsetError(`There is no class called ${node.className} in this file`, node.line);
    }
    const args = node.args.map(a => evaluate(a, env));
    const store = staticFieldsOf(cls);
    const object = {
      __javaObject: true,
      __className: cls.name,
      __id: ++objectId,
      __fields: {},
      __staticFields: store.fields,
      __staticTypes: store.types
    };
    for (const f of cls.fields) {
      if (f.isStatic) continue;
      const fromType = f.init ? staticTypeOf(f.init, env) : f.type;
      object.__fields[f.name] = {
        value: f.init
          ? coerce(evaluate(f.init, env), fromType, f.type, f.line)
          : coerce(defaultValue(f.type), f.type, f.type, f.line),
        type: f.type,
        isFinal: f.isFinal
      };
    }

    // A no-arg constructor is implicit in Java, so its absence is only an error when
    // arguments were passed.
    const ctor = pickConstructor(cls, args.length, node.line);
    if (!ctor) {
      if (args.length) {
        throw new JavaSubsetError(`${cls.name} has no constructor taking ${args.length} argument${args.length === 1 ? '' : 's'}`, node.line);
      }
      return object;
    }
    callMember(ctor, object, args, node.argTypes ?? node.args.map(a => staticTypeOf(a, env)), node.line);
    return object;
  }

  function pickConstructor(cls, argCount, line) {
    const matches = cls.constructors.filter(c => c.params.length === argCount);
    if (matches.length > 1) {
      throw new JavaSubsetError(`This subset cannot choose between two constructors of ${cls.name} that both take ${argCount} arguments — it does not compare their types`, line);
    }
    return matches[0] ?? null;
  }

  function doCall(node, env) {
    // System.out.println is recognised by shape rather than by building a fake System
    // class, because printing is the only thing anybody does with it.
    if (node.object?.type === 'Member' && node.object.name === 'out'
      && node.object.object.type === 'Name' && node.object.object.name === 'System') {
      return systemOut(node.name, node.args, env, node.line);
    }

    if (node.object?.type === 'Name') {
      const holder = node.object.name;
      if (STATIC_METHODS[holder]) {
        const fn = STATIC_METHODS[holder][node.name];
        if (!fn) {
          throw new JavaSubsetError(`${holder}.${node.name} is not in this subset — the ones that are: ${Object.keys(STATIC_METHODS[holder]).join(', ')}`, node.line);
        }
        // Evaluated once. Passing the same expression through evaluate twice would
        // double every side effect in it, which is the kind of bug a subset cannot
        // afford because the person reading the output has no way to see it happen.
        const raws = node.args.map(a => evaluate(a, env));
        return fn(raws.map(unbox), raws, node.line, node.args.map(a => staticTypeOf(a, env)));
      }
      if (classes.has(holder)) {
        const cls = classes.get(holder);
        const args = node.args.map(a => evaluate(a, env));
        const types = node.args.map(a => staticTypeOf(a, env));
        const method = cls.methods.find(m => m.name === node.name && m.params.length === args.length);
        if (!method) {
          const any = cls.methods.find(m => m.name === node.name);
          if (any && !any.isStatic) throw new JavaSubsetError(`${node.name} is not static, so it needs an instance of ${cls.name}`, node.line);
          if (any) throw new JavaSubsetError(`${node.name}() takes ${any.params.length} argument${any.params.length === 1 ? '' : 's'}, and was called with ${args.length}`, node.line);
          throw new JavaSubsetError(`${cls.name} has no static method called ${node.name}`, node.line);
        }
        if (!method.isStatic) throw new JavaSubsetError(`${node.name} is not static, so it needs an instance of ${cls.name}`, node.line);
        return callMember(method, null, args, types, node.line);
      }
    }

    if (node.object === null) {
      const me = self();
      const cls = me ? classes.get(me.__className) : program.classes[0];
      if (!cls) throw new JavaSubsetError(`There is no class to call ${node.name}() on`, node.line);
      const args = node.args.map(a => evaluate(a, env));
      const types = node.args.map(a => staticTypeOf(a, env));
      const method = cls.methods.find(m => m.name === node.name && m.params.length === args.length);
      if (!method) {
        const any = cls.methods.find(m => m.name === node.name);
        if (any) throw new JavaSubsetError(`${node.name}() takes ${any.params.length} argument${any.params.length === 1 ? '' : 's'}, and was called with ${args.length}`, node.line);
        throw new JavaSubsetError(`There is no method called ${node.name} in ${cls.name}`, node.line);
      }
      if (!method.isStatic && !me) {
        throw new JavaSubsetError(`${node.name} is not static, so it needs an instance of ${cls.name} — a static method has no "this" to call it on`, node.line);
      }
      return callMember(method, method.isStatic ? null : me, args, types, node.line);
    }

    const receiverRaw = evaluate(node.object, env);
    const receiver = unbox(receiverRaw);
    const args = node.args.map(a => evaluate(a, env));
    const argTypes = node.args.map(a => staticTypeOf(a, env));

    if (typeof receiver === 'string' || receiverRaw instanceof String) {
      return stringMethod(unbox(receiverRaw), receiverRaw, node.name, args, node.line);
    }
    if (Array.isArray(receiver)) {
      if (node.name === 'clone') return receiver.slice();
      throw new JavaSubsetError(`An array has no method called ${node.name} — .length is a field, not a method`, node.line);
    }
    if (receiver?.__javaObject) {
      const cls = classes.get(receiver.__className);
      const method = cls?.methods.find(m => m.name === node.name && m.params.length === args.length);
      if (!method) {
        const any = cls?.methods.find(m => m.name === node.name);
        if (any) throw new JavaSubsetError(`${node.name}() takes ${any.params.length} argument${any.params.length === 1 ? '' : 's'}, and was called with ${args.length}`, node.line);
        throw new JavaSubsetError(`${receiver.__className} has no method called ${node.name}`, node.line);
      }
      if (method.isStatic) throw new JavaSubsetError(`${node.name} is static, so call it as ${receiver.__className}.${node.name}(...)`, node.line);
      return callMember(method, receiver, args, argTypes, node.line);
    }
    if (receiver === null || receiver === undefined) {
      throw javaError('NullPointerException', `Cannot call ${node.name}() on null`, node.line);
    }
    throw new JavaSubsetError(`Cannot call ${node.name}() on ${typeNameOf(receiverRaw)}`, node.line);
  }

  function callMember(method, receiver, args, argTypes, line) {
    depth += 1;
    if (depth > JAVA_CALL_LIMIT) {
      depth -= 1;
      throw new JavaSubsetError(`Stopped after ${JAVA_CALL_LIMIT} nested calls — this recursion does not end`, line);
    }
    const pushed = receiver !== null && receiver !== undefined;
    if (pushed) thisStack.push(receiver);
    try {
      const scope = new Env(null);
      method.params.forEach((p, i) => {
        scope.declare(p.name, { value: coerce(args[i], argTypes?.[i] ?? 'unknown', p.type, line), type: p.type, isFinal: false });
      });
      const signal = runBlock(method.body, scope);
      const value = signal instanceof ReturnSignal ? signal.value : null;
      if (!signal && method.returnType && method.returnType !== 'void') {
        throw new JavaSubsetError(`${method.name} is declared to return ${method.returnType} but reached its closing brace without returning`, method.line);
      }
      if (signal instanceof ReturnSignal && method.returnType === 'void' && value !== null) {
        throw new JavaSubsetError(`${method.name} is void and cannot return a value`, method.line);
      }
      if (value === null || value === undefined) return null;
      return method.returnType ? coerce(value, kindOfValue(unbox(value)), method.returnType, method.line) : value;
    } finally {
      depth -= 1;
      if (pushed) thisStack.pop();
    }
  }

  function systemOut(name, argNodes, env, line) {
    if (name !== 'println' && name !== 'print') {
      throw new JavaSubsetError(`System.out.${name} is not in this subset — println and print are`, line);
    }
    const values = argNodes.map(a => evaluate(a, env));
    const types = argNodes.map(a => staticTypeOf(a, env));
    const text = values.map((v, i) => formatForPrint(v, types[i])).join(' ');
    write(name === 'println' ? `${text}\n` : text, line);
    return null;
  }

  /** The one place a static type changes an answer: a whole double prints "3.0" in
   *  Java and "3" in JavaScript, and a char prints as its character. */
  function formatForPrint(v, type) {
    if (isChar(v)) return unbox(v);
    if (v === null || v === undefined) return 'null';
    if (type === 'double' || type === 'float') return formatDouble(unbox(v));
    if (type === 'long') return String(toLong(unbox(v)));
    if (type === 'int') return String(toInt(unbox(v)));
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : formatDouble(v);
    return javaStringValue(v);
  }

  function stringMethod(text, raw, name, args, line) {
    // Before any dispatch: a char is one character wide and has no methods, so every
    // name is wrong here and saying so beats answering as if it were a String.
    if (isChar(raw)) {
      throw new JavaSubsetError(`A char has no method called ${name} — it is not a String of length one, and Java will not treat it as one`, line);
    }
    switch (name) {
      case 'length': return text.length;
      case 'charAt': {
        const i = requireInt(args, 0, 'charAt', line);
        if (i < 0 || i >= text.length) throw javaError('StringIndexOutOfBoundsException', `Index ${i} is out of bounds for length ${text.length}`, line);
        return tagChar(text[i]);
      }
      case 'indexOf': return text.indexOf(requireString(args, 0, 'indexOf', line));
      case 'substring': {
        const a = requireInt(args, 0, 'substring', line);
        const b = args.length > 1 ? requireInt(args, 1, 'substring', line) : text.length;
        if (a < 0 || b > text.length || a > b) {
          throw javaError('StringIndexOutOfBoundsException', `substring(${a}, ${b}) is out of bounds for length ${text.length}`, line);
        }
        return text.slice(a, b);
      }
      case 'equals': return text === javaStringValue(args[0]);
      case 'equalsIgnoreCase': return text.toLowerCase() === javaStringValue(args[0]).toLowerCase();
      case 'toUpperCase': return text.toUpperCase();
      case 'toLowerCase': return text.toLowerCase();
      case 'trim': return text.trim();
      case 'isEmpty': return text.length === 0;
      case 'concat': return text + requireString(args, 0, 'concat', line);
      case 'startsWith': return text.startsWith(requireString(args, 0, 'startsWith', line));
      case 'endsWith': return text.endsWith(requireString(args, 0, 'endsWith', line));
      case 'replace': {
        const from = requireString(args, 0, 'replace', line);
        const to = requireString(args, 1, 'replace', line);
        return from === '' ? text : text.split(from).join(to);
      }
      case 'compareTo': {
        const other = requireString(args, 0, 'compareTo', line);
        return text < other ? -1 : text > other ? 1 : 0;
      }
      case 'toString': return text;
      case 'hashCode': {
        // Java's own formula, because a hash that is not Java's is worse than none.
        let h = 0;
        for (let k = 0; k < text.length; k++) h = toInt(h * 31 + text.charCodeAt(k));
        return h;
      }
      default:
        throw new JavaSubsetError(`String.${name} is not in this subset — the ones that are: ${Object.keys(STRING_METHOD_TYPES).join(', ')}`, line);
    }
  }

  function requireInt(args, i, name, line) {
    const v = unbox(args[i]);
    if (typeof v !== 'number' || !Number.isInteger(v)) {
      throw new JavaSubsetError(`${name} needs an int at argument ${i + 1}, and got ${args.length > i ? describeValue(args[i]) : 'nothing'}`, line);
    }
    return v;
  }

  function requireString(args, i, name, line) {
    const v = unbox(args[i]);
    if (typeof v !== 'string') {
      throw new JavaSubsetError(`${name} needs a String at argument ${i + 1}, and got ${args.length > i ? describeValue(args[i]) : 'nothing'}`, line);
    }
    return v;
  }

  /* -------------------------------- statics ------------------------------- */

  const needNumber = (args, n, name, line) => {
    if (args.length < n) throw new JavaSubsetError(`${name} needs ${n} argument${n === 1 ? '' : 's'}, and got ${args.length}`, line);
    return args.slice(0, n).map((a, i) => {
      if (typeof a !== 'number') throw new JavaSubsetError(`${name} needs numbers, and argument ${i + 1} was ${typeNameOf(a)}`, line);
      return a;
    });
  };

  const STATIC_METHODS = {
    Math: {
      abs: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.abs', line); return Math.abs(n); },
      min: (a, r, line) => { const [x, y] = needNumber(r, 2, 'Math.min', line); return Math.min(x, y); },
      max: (a, r, line) => { const [x, y] = needNumber(r, 2, 'Math.max', line); return Math.max(x, y); },
      sqrt: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.sqrt', line); return Math.sqrt(n); },
      cbrt: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.cbrt', line); return Math.cbrt(n); },
      pow: (a, r, line) => { const [x, y] = needNumber(r, 2, 'Math.pow', line); return x ** y; },
      floor: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.floor', line); return Math.floor(n); },
      ceil: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.ceil', line); return Math.ceil(n); },
      rint: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.rint', line); return Math.round(n); },
      round: (a, r, line) => {
        const [n] = needNumber(r, 1, 'Math.round', line);
        // Java rounds half toward +Infinity; Math.round already does, so -0.5 gives 0
        // in both. floor(x + 0.5) would give -0, so Math.round is the honest one.
        return toLong(Math.round(n));
      },
      sin: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.sin', line); return Math.sin(n); },
      cos: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.cos', line); return Math.cos(n); },
      tan: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.tan', line); return Math.tan(n); },
      asin: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.asin', line); return Math.asin(n); },
      acos: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.acos', line); return Math.acos(n); },
      atan: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.atan', line); return Math.atan(n); },
      atan2: (a, r, line) => { const [y, x] = needNumber(r, 2, 'Math.atan2', line); return Math.atan2(y, x); },
      log: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.log', line); return Math.log(n); },
      log10: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.log10', line); return Math.log10(n); },
      exp: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.exp', line); return Math.exp(n); },
      hypot: (a, r, line) => { const [x, y] = needNumber(r, 2, 'Math.hypot', line); return Math.hypot(x, y); },
      signum: (a, r, line) => { const [n] = needNumber(r, 1, 'Math.signum', line); return Math.sign(n); },
      random: () => Math.random()
    },
    Integer: {
      parseInt: (a, r, line) => {
        const v = r[0];
        const radix = r.length > 1 ? r[1] : 10;
        if (typeof v !== 'string') throw new JavaSubsetError(`Integer.parseInt needs a String, and got ${typeNameOf(v)}`, line);
        if (typeof radix !== 'number') throw new JavaSubsetError(`Integer.parseInt needs an int radix, and got ${typeNameOf(radix)}`, line);
        const n = parseInt(v.trim(), radix);
        if (Number.isNaN(n)) throw javaError('NumberFormatException', `For input string: "${v}"`, line);
        return toInt(n);
      },
      valueOf: (a, r, line) => STATIC_METHODS.Integer.parseInt(a, r, line),
      toString: (a, r, line) => { needNumber(r, 1, 'Integer.toString', line); return String(toInt(r[0])); },
      toBinaryString: (a, r, line) => { needNumber(r, 1, 'Integer.toBinaryString', line); return (toInt(r[0]) >>> 0).toString(2); },
      toHexString: (a, r, line) => { needNumber(r, 1, 'Integer.toHexString', line); return (toInt(r[0]) >>> 0).toString(16); },
      toOctalString: (a, r, line) => { needNumber(r, 1, 'Integer.toOctalString', line); return (toInt(r[0]) >>> 0).toString(8); }
    },
    Double: {
      parseDouble: (a, r, line) => {
        const v = r[0];
        if (typeof v !== 'string') throw new JavaSubsetError(`Double.parseDouble needs a String, and got ${typeNameOf(v)}`, line);
        const trimmed = v.trim();
        const n = Number(trimmed);
        if (Number.isNaN(n) && trimmed.toLowerCase() !== 'nan') {
          throw javaError('NumberFormatException', `For input string: "${v}"`, line);
        }
        return n;
      },
      toString: (a, r, line) => { needNumber(r, 1, 'Double.toString', line); return formatDouble(r[0]); },
      isNaN: (a, r) => Number.isNaN(r[0])
    },
    Boolean: {
      parseBoolean: (a, r) => String(unbox(r[0])).toLowerCase() === 'true',
      toString: (a, r) => (r[0] ? 'true' : 'false')
    },
    Character: {
      isDigit: (a, r) => /[0-9]/.test(String(unbox(r[0]))),
      isLetter: (a, r) => /[A-Za-z]/.test(String(unbox(r[0]))),
      isLetterOrDigit: (a, r) => /[A-Za-z0-9]/.test(String(unbox(r[0]))),
      isWhitespace: (a, r) => /\s/.test(String(unbox(r[0]))),
      isUpperCase: (a, r) => { const s = String(unbox(r[0])); return s === s.toUpperCase() && s !== s.toLowerCase(); },
      isLowerCase: (a, r) => { const s = String(unbox(r[0])); return s === s.toLowerCase() && s !== s.toUpperCase(); },
      toUpperCase: (a, r) => tagChar(String(unbox(r[0])).toUpperCase().charAt(0)),
      toLowerCase: (a, r) => tagChar(String(unbox(r[0])).toLowerCase().charAt(0)),
      digit: (a, r, line) => { needNumber(r, 1, 'Character.digit', line); return toInt(r[0]); },
      getNumericValue: (a, r, line) => { needNumber(r, 1, 'Character.getNumericValue', line); return toInt(r[0]); }
    },
    String: {
      valueOf: (a, r, line, types) => formatForPrint(r[0], types?.[0] ?? 'unknown'),
      join: (a, r, line) => {
        const sep = requireString(r, 0, 'String.join', line);
        const rest = r.slice(1);
        if (rest.length === 1 && Array.isArray(rest[0])) return rest[0].map(javaStringValue).join(sep);
        return rest.map(x => javaStringValue(x)).join(sep);
      }
    }
  };

  /* --------------------------------- entry -------------------------------- */

  /**
   * Finds `public static void main(String[] args)`.
   *
   * Java runs the class named on the command line, and there is no command line
   * here, so it runs the class that has a main. Two of them is an error rather than
   * a silent choice, because a guess the user cannot see is the worst outcome.
   */
  const mains = [];
  for (const cls of program.classes) {
    const m = cls.methods.find(x => x.name === 'main' && x.isStatic);
    if (m) mains.push({ cls, method: m });
  }
  if (!mains.length) {
    throw new JavaSubsetError('There is no "public static void main(String[] args)" in this file, so there is nothing to run');
  }
  if (mains.length > 1) {
    throw new JavaSubsetError(`Both ${mains.map(m => m.cls.name).join(' and ')} have a main method, and this subset will not guess which one you meant`, mains[1].method.line);
  }

  // Static fields are computed once up front so a static method can read one before
  // any instance exists.
  for (const cls of program.classes) staticFieldsOf(cls);

  const { method: main } = mains[0];
  if (main.params.length !== 1 || main.params[0].type !== 'String[]') {
    throw new JavaSubsetError('main takes exactly one argument: String[] args', main.line);
  }

  const text = typeof input === 'string' ? input : '';
  const argv = text.length ? text.split('\n') : [];
  argv.__elementType = 'String';

  depth = 0;
  thisStack.length = 0;
  const scope = new Env(null);
  scope.declare(main.params[0].name, { value: argv, type: 'String[]', isFinal: false });
  const signal = runBlock(main.body, scope);
  if (signal instanceof ReturnSignal && signal.value !== null) {
    throw new JavaSubsetError('main is void and cannot return a value', main.line);
  }
  return { steps, characters: emitted };
}

/**
 * Parses and runs source in one call.
 *
 * `onOutput` receives text as it is printed, newline included for println, which
 * lets a caller forward a line at a time instead of buffering a program that might
 * print forever. `input` becomes the args array, one line per argument.
 */
export function runJavaSubset(source, { onOutput = () => {}, input = '' } = {}) {
  return runJavaProgram(parseJava(source), { onOutput, input });
}
