"use strict";

const { qname } = require("xml-name-validator");
const { functions } = require("./functions.js");
const { XPathError } = require("./values.js");

// https://www.w3.org/TR/xpath-10/#exprlex
// Scan whole names before testing for operators like `div`. Keep every other
// non-whitespace character as a token, even if invalid. A later lexical error
// must not prevent namespace resolution in an earlier step.
const name = /[A-Za-z_\u0080-\u{10FFFF}][\w.\u0080-\u{10FFFF}\-]*/v;
const tokenPattern = new RegExp(
  [
    /"[^"]*"|'[^']*'/v.source,
    /\d+(?:\.\d*)?|\.\d+/v.source,
    `${name.source}(?::(?:${name.source}|\\*))?`,
    /\$/v.source + name.source,
    /\/\/|\.\.|::|!=|<=|>=|[^ \t\r\n]/v.source,
  ].join("|"),
  "gv",
);

const axes = new Set([
  "ancestor",
  "ancestor-or-self",
  "attribute",
  "child",
  "descendant",
  "descendant-or-self",
  "following",
  "following-sibling",
  "namespace",
  "parent",
  "preceding",
  "preceding-sibling",
  "self",
]);
const nodeTests = new Set(["comment", "text", "processing-instruction", "node"]);

// https://www.w3.org/TR/xpath-10/#NT-Expr
const precedence = new Map([
  ["or", 1],
  ["and", 2],
  ["=", 3],
  ["!=", 3],
  ["<", 4],
  ["<=", 4],
  [">", 4],
  [">=", 4],
  ["+", 5],
  ["-", 5],
  ["*", 6],
  ["div", 6],
  ["mod", 6],
  ["|", 8],
]);
const unaryPrecedence = 7;

function isNameTest(token) {
  return (
    token === "*" ||
    (token !== undefined && qname(token.endsWith(":*") ? token.slice(0, -2) : token))
  );
}

function isLiteral(token) {
  return token !== undefined && token.length > 1 && (token[0] === "'" || token[0] === '"');
}

class Parser {
  constructor(source, resolvePrefix) {
    this.tokens = source.match(tokenPattern) ?? [];
    this.index = 0;
    this.resolvePrefix = resolvePrefix;
  }

  get token() {
    return this.tokens[this.index];
  }

  take() {
    if (this.token === undefined) {
      throw new XPathError("Unexpected end of expression");
    }
    return this.tokens[this.index++];
  }

  consume(token) {
    if (this.token !== token) {
      return false;
    }
    this.index++;
    return true;
  }

  expect(token) {
    if (!this.consume(token)) {
      throw new XPathError(`Expected "${token}"`);
    }
  }

  expression(minPrecedence = 1) {
    let left;
    if (minPrecedence <= unaryPrecedence && this.consume("-")) {
      left = { kind: "negate", operand: this.expression(unaryPrecedence) };
    } else {
      left = this.path();
    }

    while (precedence.get(this.token) >= minPrecedence) {
      const operator = this.take();
      const right = this.expression(precedence.get(operator) + 1);
      left = { kind: "binary", operator, left, right };
    }
    return left;
  }

  startsStep() {
    return [".", "..", "@"].includes(this.token) || isNameTest(this.token);
  }

  startsCall() {
    return this.tokens[this.index + 1] === "(" && qname(this.token);
  }

  // https://www.w3.org/TR/xpath-10/#NT-PathExpr
  path() {
    let base;
    const steps = [];
    if (this.token === "/" || this.token === "//") {
      base = { kind: "root" };
      if (this.consume("/")) {
        // After `/`, a name cannot be a binary operator, even in `/div(2)`.
        if (!this.startsStep()) {
          return base;
        }
        steps.push(this.step());
      }
    } else if (this.startsStep() && (!this.startsCall() || nodeTests.has(this.token))) {
      base = { kind: "context" };
      steps.push(this.step());
    } else {
      base = this.primary();
      const predicates = this.predicates();
      if (predicates.length > 0) {
        base = { kind: "filter", base, predicates };
      }
    }

    while (this.token === "/" || this.token === "//") {
      const separator = this.take();
      const step = this.step();
      if (separator === "//") {
        // `//x[1]` filters children separately for each parent. Only fold
        // `descendant-or-self::node()/child::x` when there are no predicates.
        if (step.axis === "child" && step.predicates.length === 0) {
          step.axis = "descendant";
        } else {
          steps.push({ axis: "descendant-or-self", test: { kind: "node" }, predicates: [] });
        }
      }
      steps.push(step);
    }
    return steps.length === 0 ? base : { kind: "path", base, steps };
  }

  step() {
    if (this.token === "." || this.token === "..") {
      const axis = this.take() === "." ? "self" : "parent";
      return { axis, test: { kind: "node" }, predicates: [] };
    }
    let axis = "child";
    if (this.consume("@")) {
      axis = "attribute";
    } else if (this.tokens[this.index + 1] === "::" && axes.has(this.token)) {
      axis = this.take();
      this.expect("::");
    }

    if (this.startsCall()) {
      const token = this.take();
      if (!nodeTests.has(token)) {
        throw new XPathError(`Invalid node test "${token}"`);
      }
      this.expect("(");
      let target = null;
      if (token === "processing-instruction" && isLiteral(this.token)) {
        target = this.take().slice(1, -1);
      }
      this.expect(")");
      return { axis, test: { kind: token, target }, predicates: this.predicates() };
    }

    const token = this.take();
    if (!isNameTest(token)) {
      throw new XPathError(`Expected a node test, found "${token}"`);
    }
    // Blink and WebKit resolve a name when its step is complete, including
    // any predicates, before parsing the next step.
    const predicates = this.predicates();
    const colon = token.indexOf(":");
    const test = { kind: "name", localName: token.slice(colon + 1), namespace: undefined };
    if (colon !== -1) {
      const prefix = token.slice(0, colon);
      test.namespace = this.resolvePrefix(prefix);
      if (test.namespace === null) {
        throw new XPathError(`Unresolved namespace prefix "${prefix}"`, "NamespaceError");
      }
    }
    return { axis, test, predicates };
  }

  predicates() {
    const predicates = [];
    while (this.consume("[")) {
      predicates.push(this.expression());
      this.expect("]");
    }
    return predicates;
  }

  primary() {
    if (this.consume("(")) {
      const value = this.expression();
      this.expect(")");
      return value;
    }
    const token = this.take();
    if (isLiteral(token)) {
      return token.slice(1, -1);
    }
    if (token[0] === "$" && qname(token.slice(1))) {
      // DOM XPath has no variable bindings. Like Blink, use the empty string.
      return "";
    }
    if (/^[\d.]/v.test(token)) {
      return Number(token);
    }
    if (!qname(token)) {
      throw new XPathError(`Unexpected token "${token}"`);
    }
    this.expect("(");
    const args = [];
    if (!this.consume(")")) {
      do {
        args.push(this.expression());
      } while (this.consume(","));
      this.expect(")");
    }

    if (!Object.hasOwn(functions, token)) {
      throw new XPathError(`Unknown function "${token}"`);
    }
    const fn = functions[token];
    if (args.length < fn.min || args.length > fn.max) {
      throw new XPathError(`Incorrect number of arguments to ${token}()`);
    }
    return { kind: "call", fn, args };
  }
}

exports.compile = (source, resolvePrefix = () => null) => {
  const parser = new Parser(source, resolvePrefix);
  const expression = parser.expression();
  if (parser.token !== undefined) {
    throw new XPathError(`Unexpected token "${parser.token}"`);
  }

  return expression;
};
