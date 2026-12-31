"use strict";

exports.createDeclarationCacheKey = createDeclarationCacheKey;
exports.getDeclarationCacheKey = getDeclarationCacheKey;
const { LRUCache } = require("lru-cache");
const { syntaxSize } = require("../utils/syntax-size.js");
const nodeUtils = require("./tree.js");

// Bound both source text and parsed syntax, including expanded declaration blocks.
exports.declarationValues = new LRUCache({
  max: 4096,
  maxSize: 4 * 1024 * 1024,
  maxEntrySize: 64 * 1024,
  sizeCalculation: (value, key) => key.length * 2 + syntaxSize(value),
});
const ruleIds = new WeakMap();
let nextRuleId = 0;

// Complete declaration values are independent of their owner. The rule grammar,
// strictness, and declared namespace prefixes affect parsing; namespace URIs do
// not. Cache immutable non-important declarations with detached names and value
// spelling. Priority overrides and CSSOM owners stay outside the shared entry.
// Expansion and resolution must not mutate it.
function createDeclarationCacheKey(source, name, rule, strict, prefixes) {
  let ruleId = ruleIds.get(rule);
  if (ruleId === undefined) {
    ruleId = nextRuleId++;
    ruleIds.set(rule, ruleId);
  }
  return `${JSON.stringify([ruleId, name, Boolean(strict), prefixes])}\0${source}`;
}

function getDeclarationCacheKey(source, name, context) {
  if (typeof source !== "string" || context.trees.length > 0) {
    return undefined;
  }
  const rule = nodeUtils.getRule({ context }).definition;
  const prefixes = context.namespaces.size === 0 ? "" : [...context.namespaces.keys()].sort();
  return createDeclarationCacheKey(source, name, rule, context.strict, prefixes);
}
