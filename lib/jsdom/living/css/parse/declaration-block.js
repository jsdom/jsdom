"use strict";

exports.parseDeclarations = parseDeclarations;
exports.resolveDeclarations = resolveDeclarations;
const { declarationValues, getDeclarationCacheKey } = require("./declaration-cache.js");
const { orderDeclarations } = require("./declarations.js");
const parser = require("./parser.js");
const expandShorthand = require("./shorthand.js");
const stringUtils = require("../utils/string.js");
const { syntaxSize, syntaxObjectSize } = require("../utils/syntax-size.js");

// https://drafts.csswg.org/cssom-1/#concept-declarations-specified-order
function resolveDeclarations(declarations, shorthands, resolve = parser.resolveDeclaration) {
  declarations = declarations.map(resolve).filter(Boolean);
  if (shorthands) {
    declarations = declarations.flatMap((declaration) => {
      return shorthands.has(declaration.name) ? expandShorthand(declaration) : declaration;
    });
  }
  return orderDeclarations(declarations);
}

function parseDeclarations(input, context) {
  let key = getDeclarationCacheKey(input, null, context);
  const cached = key === undefined ? undefined : declarationValues.get(key);
  if (cached) {
    return cached.slice();
  }
  if (key !== undefined) {
    input = stringUtils.copyString(input);
    key = stringUtils.copyString(key);
  }
  const declarations = parser.parseDeclarationList(input, context);
  const ordered = resolveDeclarations(declarations, context.definition.value.shorthands);
  if (key !== undefined) {
    const result = ordered.slice();
    const groups = new Map();
    for (const declaration of result) {
      const group = expandShorthand.getGroup(declaration);
      if (group) {
        groups.set(group, (groups.get(group) ?? 0) + 1);
      }
    }
    const seen = new Set();
    let size = key.length * 2 + syntaxObjectSize + result.length * 8;
    for (const declaration of result) {
      const group = expandShorthand.getGroup(declaration);
      if (group) {
        const count = groups.get(group);
        if (count === undefined) {
          continue;
        }
        // Ordering already deduplicated names. Equal membership therefore
        // means the original immutable expansion is retained in full.
        if (count === group.length) {
          size += group.size;
          groups.delete(group);
          continue;
        }
      }
      // Partial groups retain only their surviving members. Use the original
      // shared traversal for those members and all ungrouped declarations.
      size += syntaxSize(declaration, seen);
    }
    declarationValues.set(key, result, { size });
  }
  return ordered;
}
