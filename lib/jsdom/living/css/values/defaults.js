"use strict";

const values = require("./value.js");
const mediaSyntax = require("./media.js");

exports.auto = values.keyword("auto");
exports.collapse = values.keyword("collapse");
exports.column = values.keyword("column");
exports.comma = values.delimiter(",");
exports.ellipsis = values.keyword("ellipsis");
exports.justify = values.keyword("justify");
exports.noAutospace = values.keyword("no-autospace");
exports.noRepeat = values.keyword("no-repeat", ["<repeat-style>"]);
exports.none = values.keyword("none");
exports.notAll = mediaSyntax.query("not", "all", null);
exports.one = values.number(1);
exports.repeat = values.keyword("repeat", ["<repetition>"]);
exports.row = values.keyword("row");
exports.spaceAll = values.keyword("space-all", ["<spacing-trim>"]);
exports.spacingTrim = values.list([values.omitted, values.keyword("space-first")], " ", [
  "<spacing-trim>",
]);
exports.start = values.keyword("start");
exports.transparent = values.keyword("transparent");
exports.webkitLegacy = values.keyword("-webkit-legacy");
exports.zero = values.number(0);
exports.zeroPx = values.length(0, "px");
