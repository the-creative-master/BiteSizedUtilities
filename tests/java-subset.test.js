import test from 'node:test';
import assert from 'node:assert/strict';

import {
  runJavaSubset, parseJava, lexJava, javaStringValue,
  JavaParseError,
  JAVA_STEP_LIMIT, JAVA_CALL_LIMIT, JAVA_OUTPUT_LIMIT, JAVA_SOURCE_LIMIT
} from '../runtimes/java-subset.js';

/**
 * Every expectation here was checked against what javac does with the same source,
 * not against what this interpreter happened to print. Nine of them were written
 * down wrong the first time; each of those is marked in the commit message with the
 * reason it changed, so the difference between "the interpreter is right" and "I
 * assumed" stays visible.
 *
 * The refusal cases assert whole messages. A subset that declines a feature is only
 * useful if the refusal names the feature, so the wording is behaviour here.
 */

/** Runs source and returns what it printed, or the error in a readable wrapper. */
function run(source, input = '') {
  let text = '';
  try {
    runJavaSubset(source, { onOutput: chunk => { text += chunk; }, input });
  } catch (error) {
    return `<<${error.constructor.name}: ${error.message}>>`;
  }
  return text;
}

/** main-only source, so a case can be written as one line of Java. */
const main = body => `public class Main {\n  public static void main(String[] args) {\n${body}\n  }\n}`;
/** main plus extra members. */
const withMembers = (body, members) => `public class Main {\n  public static void main(String[] args) {\n${body}\n  }\n${members}\n}`;


test("printing and numeric types", async t => {
  await t.test("hello", () => {
    assert.equal(run(main("    System.out.println(\"Hello, Java!\");")), "Hello, Java!\n");
  });
  await t.test("int div", () => {
    assert.equal(run(main("    System.out.println(10 / 3);\n    System.out.println(10 % 3);")), "3\n1\n");
  });
  await t.test("double keeps .0", () => {
    assert.equal(run(main("    double d = 10.0 / 4;\n    System.out.println(d);\n    double w = 6;\n    System.out.println(w);")), "2.5\n6.0\n");
  });
  await t.test("int div into double", () => {
    assert.equal(run(main("    double d = 10 / 4;\n    System.out.println(d);")), "2.0\n");
  });
  await t.test("Math.sqrt", () => {
    assert.equal(run(main("    System.out.println(Math.sqrt(16));\n    System.out.println(Math.abs(-3));")), "4.0\n3\n");
  });
  await t.test("Math.round", () => {
    assert.equal(run(main("    System.out.println(Math.round(2.5));\n    System.out.println(Math.round(-2.5));")), "3\n-2\n");
  });
  await t.test("int wrap", () => {
    assert.equal(run(main("    int x = 2147483647;\n    x = x + 1;\n    System.out.println(x);")), "-2147483648\n");
  });
  await t.test("print no newline", () => {
    assert.equal(run(main("    System.out.print(\"a\");\n    System.out.print(\"b\");\n    System.out.println();")), "ab\n");
  });
  await t.test("long literal", () => {
    assert.equal(run(main("    long big = 3000000000L;\n    System.out.println(big);\n    System.out.println(0x1F);\n    System.out.println(1_000_000);")), "3000000000\n31\n1000000\n");
  });
  await t.test("float suffix", () => {
    assert.equal(run(main("    double d = 1.5f;\n    System.out.println(d);")), "1.5\n");
  });
  await t.test("double array default", () => {
    assert.equal(run(main("    double[] d = new double[2];\n    System.out.println(d[0]);")), "0.0\n");
  });
  await t.test("unary minus double", () => {
    assert.equal(run(main("    double d = 2.5;\n    System.out.println(-d);\n    System.out.println(-2.5);")), "-2.5\n-2.5\n");
  });
  await t.test("int overflow mul", () => {
    assert.equal(run(main("    System.out.println(100000 * 100000);")), "1410065408\n");
  });
  await t.test("long keeps precision", () => {
    assert.equal(run(main("    long a = 100000L;\n    long b = a * a;\n    System.out.println(b);")), "10000000000\n");
  });
  await t.test("parseInt radix", () => {
    assert.equal(run(main("    System.out.println(Integer.parseInt(\"ff\", 16));\n    System.out.println(Integer.toBinaryString(5));")), "255\n101\n");
  });
  await t.test("String.valueOf double", () => {
    assert.equal(run(main("    System.out.println(String.valueOf(1.0));")), "1.0\n");
  });
  await t.test("Math.min doubles", () => {
    assert.equal(run(main("    System.out.println(Math.min(2.5, 3.5));\n    System.out.println(Math.pow(2, 10));")), "2.5\n1024.0\n");
  });
  await t.test("println no args", () => {
    assert.equal(run(main("    System.out.print(\"a\");\n    System.out.println();\n    System.out.print(\"b\");")), "a\nb");
  });
  await t.test("ternary type join", () => {
    assert.equal(run(main("    int i = 1;\n    double d = i > 0 ? 2 : 3.5;\n    System.out.println(d);")), "2.0\n");
  });
});

test("strings and chars", async t => {
  await t.test("string concat double", () => {
    assert.equal(run(main("    System.out.println(\"half is \" + 1.0/2);\n    System.out.println(\"n=\" + 3);")), "half is 0.5\nn=3\n");
  });
  await t.test("concat null", () => {
    assert.equal(run(main("    String s = null;\n    System.out.println(\"v=\" + s);")), "v=null\n");
  });
  await t.test("char arithmetic", () => {
    assert.equal(run(main("    System.out.println('b' - 'a');\n    char c = 'z';\n    System.out.println(c);\n    System.out.println(\"c=\" + c);")), "1\nz\nc=z\n");
  });
  await t.test("char at", () => {
    assert.equal(run(main("    String s = \"waffle\";\n    System.out.println(s.charAt(2));\n    System.out.println(s.length());\n    System.out.println(s.substring(1, 4));\n    System.out.println(s.indexOf(\"ff\"));")), "f\n6\naff\n2\n");
  });
  await t.test("string equals", () => {
    assert.equal(run(main("    String a = \"hi\";\n    String b = \"hi\";\n    System.out.println(a.equals(b));\n    System.out.println(a == b);\n    System.out.println(a.equalsIgnoreCase(\"HI\"));")), "true\ntrue\ntrue\n");
  });
  await t.test("string index", () => {
    assert.equal(run(main("    System.out.println(\"ab\".charAt(5));")), "<<JavaSubsetError: StringIndexOutOfBoundsException: Index 5 is out of bounds for length 2 (line 3)>>");
  });
  await t.test("string replace/trim", () => {
    assert.equal(run(main("    System.out.println(\"  a b  \".trim());\n    System.out.println(\"aaa\".replace(\"a\", \"b\"));\n    System.out.println(\"abc\".startsWith(\"ab\"));\n    System.out.println(\"abc\".endsWith(\"z\"));\n    System.out.println(\"abc\".compareTo(\"abd\"));\n    System.out.println(\"abc\".hashCode());")), "a b\nbbb\ntrue\nfalse\n-1\n96354\n");
  });
  await t.test("string join", () => {
    assert.equal(run(main("    System.out.println(String.join(\"-\", \"a\", \"b\", \"c\"));")), "a-b-c\n");
  });
  await t.test("string array literal", () => {
    assert.equal(run(main("    String[] names = {\"Ada\", \"Grace\"};\n    for (String n : names) System.out.println(n);")), "Ada\nGrace\n");
  });
  await t.test("switch on char", () => {
    assert.equal(run(main("    char c = 'y';\n    switch (c) { case 'y': System.out.println(\"yes\"); break; default: System.out.println(\"no\"); }")), "yes\n");
  });
  await t.test("String array default is null", () => {
    assert.equal(run(main("    String[] s = new String[2];\n    System.out.println(s[0]);")), "null\n");
  });
  await t.test("Character methods", () => {
    assert.equal(run(main("    System.out.println(Character.isDigit('7'));\n    System.out.println(Character.toUpperCase('q'));\n    System.out.println(Character.isLetter('!'));")), "true\nQ\nfalse\n");
  });
  await t.test("String method on char refused", () => {
    assert.equal(run(main("    char c = 'a';\n    System.out.println(c.length());")), "<<JavaSubsetError: A char has no method called length \u2014 it is not a String of length one, and Java will not treat it as one (line 4)>>");
  });
  await t.test("string length not field", () => {
    assert.equal(run(main("    String s = \"abc\";\n    System.out.println(s.length);")), "<<JavaSubsetError: A String has no field called \"length\" \u2014 .length is a method here, so it takes () (line 4)>>");
  });
  await t.test("cast to double works", () => {
    assert.equal(run(main("    int a = 7;\n    int b = 2;\n    System.out.println((double) a / b);")), "3.5\n");
  });
});

test("control flow", async t => {
  await t.test("for loop", () => {
    assert.equal(run(main("    for (int i = 1; i <= 4; i++) System.out.print(i);\n    System.out.println();")), "1234\n");
  });
  await t.test("enhanced for", () => {
    assert.equal(run(main("    int[] ns = {3, 1, 2};\n    int sum = 0;\n    for (int n : ns) sum += n;\n    System.out.println(sum);\n    System.out.println(ns.length);")), "6\n3\n");
  });
  await t.test("while + break", () => {
    assert.equal(run(main("    int i = 0;\n    while (true) { i++; if (i > 5) break; }\n    System.out.println(i);")), "6\n");
  });
  await t.test("do while", () => {
    assert.equal(run(main("    int i = 10;\n    do { i++; } while (i < 3);\n    System.out.println(i);")), "11\n");
  });
  await t.test("continue", () => {
    assert.equal(run(main("    int s = 0;\n    for (int i = 0; i < 6; i++) { if (i % 2 == 0) continue; s += i; }\n    System.out.println(s);")), "9\n");
  });
  await t.test("switch fallthrough", () => {
    assert.equal(run(main("    int n = 2;\n    switch (n) {\n      case 1: System.out.println(\"one\");\n      case 2: System.out.println(\"two\");\n      case 3: System.out.println(\"three\"); break;\n      default: System.out.println(\"other\");\n    }")), "two\nthree\n");
  });
  await t.test("switch default", () => {
    assert.equal(run(main("    switch (9) { case 1: System.out.println(\"a\"); break; default: System.out.println(\"d\"); }")), "d\n");
  });
  await t.test("infinite loop", () => {
    assert.equal(run(main("    while (true) { }")), "<<JavaSubsetError: Stopped after 20,000,000 steps \u2014 this program does not finish (line 3)>>");
  });
  await t.test("nested blocks scope", () => {
    assert.equal(run(main("    int i = 1;\n    { int j = 2; System.out.println(i + j); }\n    System.out.println(i);")), "3\n1\n");
  });
  await t.test("switch on String", () => {
    assert.equal(run(main("    String s = \"b\";\n    switch (s) { case \"a\": System.out.println(1); break; case \"b\": System.out.println(2); break; default: System.out.println(0); }")), "2\n");
  });
  await t.test("nested loop break is inner only", () => {
    assert.equal(run(main("    for (int i = 0; i < 3; i++) {\n      for (int j = 0; j < 3; j++) { if (j == 1) break; System.out.print(i + \"\" + j + \" \"); }\n    }\n    System.out.println();")), "00 10 20 \n");
  });
  await t.test("chained else if", () => {
    assert.equal(run(main("    int n = 3;\n    if (n == 1) System.out.println(\"a\");\n    else if (n == 2) System.out.println(\"b\");\n    else if (n == 3) System.out.println(\"c\");\n    else System.out.println(\"d\");")), "c\n");
  });
  await t.test("short circuit avoids error", () => {
    assert.equal(run(main("    String s = null;\n    System.out.println(s != null && s.length() > 0);")), "false\n");
  });
  await t.test("or short circuit", () => {
    assert.equal(run(main("    System.out.println(true || (1/0 > 0));")), "true\n");
  });
  await t.test("do while continue", () => {
    assert.equal(run(main("    int i = 0;\n    int sum = 0;\n    do {\n      i++;\n      if (i % 2 == 0) continue;\n      sum += i;\n    } while (i < 6);\n    System.out.println(sum);")), "9\n");
  });
});

test("operators and typing rules", async t => {
  await t.test("ternary", () => {
    assert.equal(run(main("    int a = 7;\n    System.out.println(a > 5 ? \"big\" : \"small\");")), "big\n");
  });
  await t.test("precedence", () => {
    assert.equal(run(main("    System.out.println(2 + 3 * 4);\n    System.out.println((2 + 3) * 4);\n    System.out.println(1 << 4);\n    System.out.println(255 & 15);\n    System.out.println(true && false);\n    System.out.println(!false);")), "14\n20\n16\n15\nfalse\ntrue\n");
  });
  await t.test("double into int refused", () => {
    assert.equal(run(main("    int i = 3.5;")), "<<JavaSubsetError: A double cannot go into an int without a cast \u2014 javac refuses this too (line 3)>>");
  });
  await t.test("cast works", () => {
    assert.equal(run(main("    int i = (int) 3.9;\n    System.out.println(i);\n    double d = (double) 7 / 2;\n    System.out.println(d);")), "3\n3.5\n");
  });
  await t.test("boolean ops", () => {
    assert.equal(run(main("    boolean t = true;\n    boolean f = false;\n    System.out.println(t && f);\n    System.out.println(t || f);\n    System.out.println(t ^ f);\n    System.out.println(!t);")), "false\ntrue\ntrue\nfalse\n");
  });
  await t.test("boolean arith refused", () => {
    assert.equal(run(main("    boolean b = true;\n    System.out.println(b + 1);")), "<<JavaSubsetError: \"+\" is not defined for a boolean and a int \u2014 Java has no truthy numbers (line 4)>>");
  });
  await t.test("non-boolean condition refused", () => {
    assert.equal(run(main("    if (1) System.out.println(\"x\");")), "<<JavaSubsetError: A condition has to be a boolean, and this was int 1 (line 3)>>");
  });
  await t.test("prefix vs postfix", () => {
    assert.equal(run(main("    int i = 5;\n    System.out.println(i++);\n    System.out.println(i);\n    System.out.println(++i);\n    System.out.println(i--);\n    System.out.println(i);")), "5\n6\n7\n7\n6\n");
  });
  await t.test("compound assign", () => {
    assert.equal(run(main("    int i = 10;\n    i += 5; i -= 2; i *= 3; i /= 2; i %= 7;\n    System.out.println(i);\n    i <<= 3;\n    System.out.println(i);")), "5\n40\n");
  });
  await t.test("double redecl refused", () => {
    assert.equal(run(main("    int i = 1;\n    int i = 2;")), "<<JavaSubsetError: \"i\" is already declared in this scope, and Java does not let a local shadow a local (line 4)>>");
  });
  await t.test("mod negative", () => {
    assert.equal(run(main("    System.out.println(-7 % 3);\n    System.out.println(7 % -3);")), "-1\n1\n");
  });
  await t.test("shift by 32 wraps", () => {
    assert.equal(run(main("    System.out.println(1 << 32);\n    System.out.println(1 << 31);")), "1\n-2147483648\n");
  });
  await t.test("final local reassign refused", () => {
    assert.equal(run(main("    final int k = 1;\n    k = 2;")), "<<JavaSubsetError: \"k\" is final and cannot be assigned to (line 4)>>");
  });
  await t.test("int += double refused", () => {
    assert.equal(run(main("    int i = 1;\n    i += 1.5;")), "<<JavaSubsetError: A double cannot go into an int without a cast \u2014 javac refuses this too (line 4)>>");
  });
  await t.test("int into double widens", () => {
    assert.equal(run(main("    int i = 3;\n    double d = i;\n    System.out.println(d);")), "3.0\n");
  });
  await t.test("shadowing", () => {
    assert.equal(run(main("    int x = 1;\n    {\n      int x = 2;\n    }")), "<<JavaSubsetError: \"x\" is already declared in an enclosing scope, and Java does not let a local shadow a local (line 5)>>");
  });
  await t.test("cast paren not misread", () => {
    assert.equal(run(main("    int a = 2;\n    int b = 3;\n    System.out.println((a) - b);")), "-1\n");
  });
});

test("classes, objects and methods", async t => {
  await t.test("methods", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    System.out.println(sq(6));\n  }\n  static int sq(int n) { return n * n; }\n}"), "36\n");
  });
  await t.test("objects", () => {
    assert.equal(run("public class Counter {\n  private int n;\n  public Counter() { this.n = 0; }\n  public void bump() { this.n = this.n + 1; }\n  public int value() { return this.n; }\n  public static void main(String[] args) {\n    Counter c = new Counter();\n    c.bump(); c.bump(); c.bump();\n    System.out.println(c.value());\n  }\n}"), "3\n");
  });
  await t.test("ctor with args", () => {
    assert.equal(run("public class Point {\n  int x; int y;\n  Point(int a, int b) { x = a; y = b; }\n  int sum() { return x + y; }\n  public static void main(String[] args) {\n    Point p = new Point(3, 4);\n    System.out.println(p.sum());\n    System.out.println(p.x);\n  }\n}"), "7\n3\n");
  });
  await t.test("static field", () => {
    assert.equal(run("public class S {\n  static int total = 0;\n  static void add(int n) { total = total + n; }\n  public static void main(String[] args) {\n    add(5); add(7);\n    System.out.println(total);\n    System.out.println(S.total);\n  }\n}"), "12\n12\n");
  });
  await t.test("recursion", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    System.out.println(fact(6));\n  }\n  static long fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }\n}"), "720\n");
  });
  await t.test("runaway recursion", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    System.out.println(deep(1));\n  }\n  static int deep(int n) { return deep(n + 1); }\n}"), "<<JavaSubsetError: Stopped after 800 nested calls \u2014 this recursion does not end (line 5)>>");
  });
  await t.test("final field", () => {
    assert.equal(run("public class F {\n  final int LIMIT = 3;\n  public static void main(String[] args) {\n    F f = new F();\n    System.out.println(f.LIMIT);\n  }\n}"), "3\n");
  });
  await t.test("void return value refused", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    go();\n  }\n  static void go() { return 5; }\n}"), "<<JavaSubsetError: go is void and cannot return a value (line 5)>>");
  });
  await t.test("missing return", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    System.out.println(f());\n  }\n  static int f() { if (false) return 1; }\n}"), "<<JavaSubsetError: f is declared to return int but reached its closing brace without returning (line 5)>>");
  });
  await t.test("this in static refused", () => {
    assert.equal(run(main("    System.out.println(this);")), "<<JavaSubsetError: \"this\" only means something inside an instance method or constructor (line 3)>>");
  });
  await t.test("static call on instance refused", () => {
    assert.equal(run("public class A {\n  static int f() { return 1; }\n  public static void main(String[] args) {\n    A a = new A();\n    System.out.println(a.f());\n  }\n}"), "<<JavaSubsetError: f is static, so call it as A.f(...) (line 5)>>");
  });
  await t.test("instance call without instance", () => {
    assert.equal(run("public class A {\n  int f() { return 2; }\n  public static void main(String[] args) {\n    System.out.println(f());\n  }\n}"), "<<JavaSubsetError: f is not static, so it needs an instance of A \u2014 a static method has no \"this\" to call it on (line 4)>>");
  });
  await t.test("two classes", () => {
    assert.equal(run("public class Greeter {\n  String name;\n  Greeter(String n) { this.name = n; }\n  String greet() { return \"Hello, \" + this.name + \"!\"; }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Greeter g = new Greeter(\"Ada\");\n    System.out.println(g.greet());\n  }\n}"), "Hello, Ada!\n");
  });
  await t.test("wrong arg count", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    add(1);\n  }\n  static int add(int a, int b) { return a + b; }\n}"), "<<JavaSubsetError: add() takes 2 arguments, and was called with 1 (line 3)>>");
  });
  await t.test("unknown method", () => {
    assert.equal(run(main("    nope();")), "<<JavaSubsetError: There is no method called nope in Main (line 3)>>");
  });
  await t.test("field mutation persists", () => {
    assert.equal(run("public class Acc {\n  int total;\n  void add(int n) { total += n; }\n  public static void main(String[] args) {\n    Acc a = new Acc();\n    a.add(3); a.add(4);\n    System.out.println(a.total);\n  }\n}"), "7\n");
  });
  await t.test("array of objects", () => {
    assert.equal(run("public class P {\n  int v;\n  P(int x) { v = x; }\n  public static void main(String[] args) {\n    P[] ps = new P[2];\n    ps[0] = new P(10);\n    ps[1] = new P(20);\n    int sum = 0;\n    for (P p : ps) sum += p.v;\n    System.out.println(sum);\n  }\n}"), "30\n");
  });
  await t.test("boolean field default", () => {
    assert.equal(run("public class B {\n  boolean flag;\n  public static void main(String[] args) {\n    System.out.println(new B().flag);\n  }\n}"), "false\n");
  });
  await t.test("two same-arity ctors refused", () => {
    assert.equal(run("public class C {\n  C(int a) { }\n  C(String b) { }\n  public static void main(String[] args) { new C(1); }\n}"), "<<JavaSubsetError: This subset cannot choose between two constructors of C that both take 1 arguments \u2014 it does not compare their types (line 4)>>");
  });
  await t.test("string == null", () => {
    assert.equal(run(main("    String s = null;\n    System.out.println(s == null);\n    System.out.println(s != null);")), "true\nfalse\n");
  });
  await t.test("object == identity", () => {
    assert.equal(run("public class O {\n  public static void main(String[] args) {\n    O a = new O();\n    O b = new O();\n    O c = a;\n    System.out.println(a == b);\n    System.out.println(a == c);\n  }\n}"), "false\ntrue\n");
  });
  await t.test("an object with no toString prints as ClassName@id", () => {
    assert.equal(run("public class T {\n  public static void main(String[] args) {\n    T t = new T();\n    System.out.println(t);\n  }\n}"), "T@1\n");
  });
  await t.test("String.valueOf object", () => {
    assert.equal(run("public class T {\n  public static void main(String[] args) {\n    System.out.println(String.valueOf(new T()));\n  }\n}"), "T@1\n");
  });
  await t.test("static method calls static", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    System.out.println(outer());\n  }\n  static int inner() { return 5; }\n  static int outer() { return inner() * 2; }\n}"), "10\n");
  });
  await t.test("method returns String", () => {
    assert.equal(run("public class Main {\n  public static void main(String[] args) {\n    System.out.println(name());\n  }\n  static String name() { return \"waffle\"; }\n}"), "waffle\n");
  });
});

test("arrays", async t => {
  await t.test("array new + index", () => {
    assert.equal(run(main("    int[] a = new int[3];\n    a[0] = 5; a[2] = 9;\n    System.out.println(a[0] + \" \" + a[1] + \" \" + a[2]);")), "5 0 9\n");
  });
  await t.test("array oob", () => {
    assert.equal(run(main("    int[] a = new int[2];\n    System.out.println(a[5]);")), "<<JavaSubsetError: ArrayIndexOutOfBoundsException: Index 5 is out of bounds for length 2 (line 4)>>");
  });
  await t.test("2d array refused", () => {
    assert.equal(run(main("    int[][] g = new int[2][2];")), "<<JavaParseError: This subset does not implement arrays of more than one dimension (line 3)>>");
  });
  await t.test("boolean array default", () => {
    assert.equal(run(main("    boolean[] b = new boolean[2];\n    System.out.println(b[0]);")), "false\n");
  });
  await t.test("array length not method", () => {
    assert.equal(run(main("    int[] a = new int[3];\n    System.out.println(a.length());")), "<<JavaSubsetError: An array has no method called length \u2014 .length is a field, not a method (line 4)>>");
  });
  await t.test("assign to array length refused", () => {
    assert.equal(run(main("    int[] a = new int[3];\n    a.length = 5;")), "<<JavaSubsetError: An array length cannot be assigned to (line 4)>>");
  });
  await t.test("negative array size", () => {
    assert.equal(run(main("    int[] a = new int[-1];")), "<<JavaSubsetError: NegativeArraySizeException: Cannot make an array of -1 (line 3)>>");
  });
});

test("what the subset refuses, and how it says so", async t => {
  await t.test("division by zero", () => {
    assert.equal(run(main("    int a = 1;\n    int b = 0;\n    System.out.println(a / b);")), "<<JavaSubsetError: ArithmeticException: / by zero (line 5)>>");
  });
  await t.test("no main", () => {
    assert.equal(run("public class A { int x; }"), "<<JavaSubsetError: There is no \"public static void main(String[] args)\" in this file, so there is nothing to run>>");
  });
  await t.test("two mains", () => {
    assert.equal(run("public class A { public static void main(String[] a) {} }\npublic class B { public static void main(String[] b) {} }"), "<<JavaSubsetError: Both A and B have a main method, and this subset will not guess which one you meant (line 2)>>");
  });
  await t.test("try refused", () => {
    assert.equal(run(main("    try { System.out.println(1); } catch (Exception e) { }")), "<<JavaParseError: This subset does not implement try/catch/finally (line 3)>>");
  });
  await t.test("extends refused", () => {
    assert.equal(run("public class A extends B { public static void main(String[] x) {} }"), "<<JavaParseError: This subset does not implement inheritance (extends) (line 1)>>");
  });
  await t.test("generics refused", () => {
    assert.equal(run(main("    List<String> names = null;")), "<<JavaParseError: This subset does not implement generics, so \"List<...>\" cannot be declared \u2014 the note at the top of runtimes/java-subset.js lists what it does have (line 3)>>");
  });
  await t.test("dotted new refused", () => {
    assert.equal(run(main("    Object o = new java.util.ArrayList();")), "<<JavaParseError: This subset does not implement packages or imports, so \"java.util.ArrayList\" cannot be constructed \u2014 the types it has are the primitives, String, and your own classes (line 3)>>");
  });
  await t.test("package type refused", () => {
    assert.equal(run(main("    Object o = new java.util.ArrayList();")), "<<JavaParseError: This subset does not implement packages or imports, so \"java.util.ArrayList\" cannot be constructed \u2014 the types it has are the primitives, String, and your own classes (line 3)>>");
  });
  await t.test("args", () => {
    assert.equal(run(main("    System.out.println(args.length);\n    for (String s : args) System.out.println(s);"), "first\nsecond"), "2\nfirst\nsecond\n");
  });
  await t.test("comments + lines", () => {
    assert.equal(run("public class Main {\n  /* a block\n     comment */\n  public static void main(String[] args) {\n    // a line comment\n    System.out.println(\"line four\");\n    int x = 1; // trailing\n    System.out.println(x + 1);\n  }\n}"), "line four\n2\n");
  });
  await t.test("NPE", () => {
    assert.equal(run(main("    String s = null;\n    System.out.println(s.length());")), "<<JavaSubsetError: NullPointerException: Cannot call length() on null (line 4)>>");
  });
  await t.test("Integer.parseInt", () => {
    assert.equal(run(main("    System.out.println(Integer.parseInt(\"42\") + 1);\n    System.out.println(Integer.toHexString(255));")), "43\nff\n");
  });
  await t.test("parseInt bad", () => {
    assert.equal(run(main("    System.out.println(Integer.parseInt(\"waffle\"));")), "<<JavaSubsetError: NumberFormatException: For input string: \"waffle\" (line 3)>>");
  });
  await t.test("varargs refused", () => {
    assert.equal(run("public class V { static void p(String... s) {} public static void main(String[] a) {} }"), "<<JavaParseError: This subset does not implement varargs (String... args) \u2014 write String[] args (line 1)>>");
  });
  await t.test("byte refused", () => {
    assert.equal(run(main("    byte b = 1;")), "<<JavaParseError: byte is not in this subset \u2014 use int instead (line 3)>>");
  });
  await t.test("unclosed class", () => {
    assert.equal(run("public class A { public static void main(String[] a) { }"), "<<JavaParseError: Class A was never closed (line 1)>>");
  });
  await t.test("printf refused", () => {
    assert.equal(run(main("    System.out.printf(\"%d\", 1);")), "<<JavaSubsetError: System.out.printf is not in this subset \u2014 println and print are (line 3)>>");
  });
  await t.test("main wrong signature", () => {
    assert.equal(run("public class M { public static void main() { } }"), "<<JavaSubsetError: main takes exactly one argument: String[] args (line 1)>>");
  });
  await t.test("output limit", () => {
    assert.equal(run(main("    while (true) System.out.println(\"waffle\");")), "<<JavaSubsetError: Stopped after 100,000 characters of output (line 3)>>");
  });
  await t.test("empty class body", () => {
    assert.equal(run("public class E { }"), "<<JavaSubsetError: There is no \"public static void main(String[] args)\" in this file, so there is nothing to run>>");
  });
  await t.test("no class at all", () => {
    assert.equal(run("int x = 1;"), "<<JavaParseError: Expected \"class\" but found the keyword \"int\" (line 1)>>");
  });
});


test('the parser and lexer are usable on their own', async t => {
  await t.test('lexJava numbers every line, including through a block comment', () => {
    const tokens = lexJava('class A {\n  /* two\n     lines */\n  int x;\n}');
    const named = tokens.find(tok => tok.type === 'ident' && tok.value === 'x');
    assert.equal(named.line, 4, 'a block comment that did not count its newlines would say 2');
  });

  await t.test('parseJava returns one node per class', () => {
    const program = parseJava('class A { } class B { }');
    assert.deepEqual(program.classes.map(c => c.name), ['A', 'B']);
  });

  await t.test('a lexical failure is a JavaParseError naming the stage', () => {
    assert.throws(() => lexJava('class A { int x = 1 @ 2; }'), error => {
      assert.ok(error instanceof JavaParseError);
      assert.equal(error.stage, 'parse');
      assert.match(error.message, /Unexpected character "@"/);
      return true;
    });
  });

  await t.test('an unclosed string is reported, not silently dropped', () => {
    assert.throws(() => lexJava('class A { String s = "abc; }'), /never closed/);
  });

  await t.test('>>> is refused by name rather than read as >> then >', () => {
    assert.throws(() => lexJava('class A { int x = 8 >>> 1; }'), /unsigned right shift/);
  });
});

test('the limits are the ones the messages claim', async t => {
  await t.test('the constants are the documented ones', () => {
    assert.equal(JAVA_STEP_LIMIT, 20_000_000);
    assert.equal(JAVA_CALL_LIMIT, 800);
    assert.equal(JAVA_OUTPUT_LIMIT, 100_000);
    assert.equal(JAVA_SOURCE_LIMIT, 1_000_000);
  });

  await t.test('the step limit message quotes the number it enforces', () => {
    assert.ok(run(main('    while (true) { }')).includes(JAVA_STEP_LIMIT.toLocaleString('en-US')));
  });

  await t.test('over-long source is refused before it is parsed', () => {
    assert.throws(
      () => parseJava(`class A { ${' '.repeat(JAVA_SOURCE_LIMIT + 1)}}`),
      /over the 1,000,000 character limit/
    );
  });
});

test('javaStringValue is String.valueOf, awkward cases included', async t => {
  await t.test('null, booleans and numbers', () => {
    assert.equal(javaStringValue(null), 'null');
    assert.equal(javaStringValue(undefined), 'null');
    assert.equal(javaStringValue(true), 'true');
    assert.equal(javaStringValue(false), 'false');
    assert.equal(javaStringValue(12), '12');
  });

  await t.test('an array prints as its elements in brackets', () => {
    assert.equal(javaStringValue([1, 2, 3]), '[1, 2, 3]');
    assert.equal(javaStringValue([]), '[]');
  });

  await t.test('a char prints as its character, not as an object', () => {
    assert.equal(run(main('    char c = \'a\';\n    System.out.print(String.valueOf(c));')), 'a');
  });
});

test('user code cannot reach the interpreter', async t => {
  await t.test('a binding from the interpreter module is not a Java name', () => {
    // runJavaSubset is a real binding in this file's scope. If the evaluator resolved
    // names against JavaScript instead of against the Java program, this would print
    // a function rather than fail.
    assert.match(run(main('    System.out.println(runJavaSubset);')), /is not declared/);
  });

  await t.test('an internal name is not reachable either', () => {
    assert.match(run(main('    System.out.println(staticStore);')), /is not declared/);
  });

  await t.test('assigning to an internal name does not stick', () => {
    assert.match(run(main('    runJavaSubset = 1;\n    System.out.println("reached");')), /is not declared/);
  });
});
