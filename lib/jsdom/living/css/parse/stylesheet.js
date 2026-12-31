"use strict";

exports.parseRule = parseRule;
exports.parseStyleSheet = parseStyleSheet;
const { resolveDeclarations } = require("./declaration-block.js");
const { NestingLimitError } = require("./errors.js");
const parser = require("./parser.js");
const stringUtils = require("../utils/string.js");
const values = require("../values/value.js");
const { LRUCache } = require("lru-cache");
const { syntaxSize, syntaxObjectSize } = require("../utils/syntax-size.js");

const styleSheetSyntax = new LRUCache({
  max: 256,
  maxSize: 8 * 1024 * 1024,
  sizeCalculation: (entry) => entry.size,
});

// Expand eager declaration blocks before sizing and caching the stylesheet.
// Deferred blocks keep their source order until their declarations are read.
function resolveRuleDeclarations({ block, definition }) {
  if (!block) {
    return;
  }
  for (let index = 0; index < block.length; index++) {
    const content = block[index];
    if (!Array.isArray(content)) {
      resolveRuleDeclarations(content);
    } else if (definition.value.shorthands && !definition.deferDeclarations) {
      block[index] = resolveDeclarations(content, definition.value.shorthands);
    }
  }
}

function parseRule(input, context) {
  const rule = parser.parseRuleSyntax(input, context);
  if (!values.isParseErrorInfo(rule)) {
    resolveRuleDeclarations(rule);
  }
  return rule;
}

function parseStyleSheet(input, onError) {
  const key = typeof input === "string" ? input : undefined;
  const cached = key === undefined ? undefined : styleSheetSyntax.get(key);
  if (cached) {
    if (onError) {
      for (const diagnostic of cached.diagnostics) {
        const error = new SyntaxError(diagnostic.message);
        error.offset = diagnostic.offset;
        onError(error);
      }
    }
    return cached.rules;
  }
  const reported = [];
  let diagnosticSize = syntaxObjectSize;
  const diagnostics = {
    onError(error) {
      reported.push({ message: error.message, offset: error.offset });
      diagnosticSize += syntaxObjectSize + error.message.length * 2;
      onError?.(error);
    },
  };
  let rules;
  try {
    rules = parser.parseStyleSheetSyntax(input, diagnostics);
  } catch (error) {
    if (!(error instanceof NestingLimitError)) {
      throw error;
    }
    onError?.(error);
    return [];
  } finally {
    // Cached parse contexts can retain streams, so always release the callback.
    diagnostics.onError = undefined;
  }
  for (const rule of rules) {
    resolveRuleDeclarations(rule);
  }
  const sourceSize = key === undefined ? Infinity : key.length * 2 + diagnosticSize;
  if (sourceSize <= styleSheetSyntax.maxSize) {
    const entry = {
      rules,
      diagnostics: reported,
      size: sourceSize + syntaxSize(rules, new Set(), styleSheetSyntax.maxSize - sourceSize),
    };
    if (entry.size <= styleSheetSyntax.maxSize) {
      styleSheetSyntax.set(stringUtils.copyString(key), entry);
    }
  }
  return rules;
}
