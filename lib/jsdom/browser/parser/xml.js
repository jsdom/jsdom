"use strict";

const { SaxesParser } = require("saxes");
const { characterEntities } = require("character-entities");

const DOMException = require("../../../generated/idl/DOMException.js");

const { createElement } = require("../../living/helpers/create-element.js");

const DocumentFragment = require("../../../generated/idl/DocumentFragment.js");
const DocumentType = require("../../../generated/idl/DocumentType.js");
const CDATASection = require("../../../generated/idl/CDATASection.js");
const Comment = require("../../../generated/idl/Comment.js");
const ProcessingInstruction = require("../../../generated/idl/ProcessingInstruction.js");
const Text = require("../../../generated/idl/Text.js");

const attributes = require("../../living/attributes.js");
const { HTML_NS } = require("../../living/helpers/namespaces.js");

// The optional external ID is either `SYSTEM "systemId"` or `PUBLIC "publicId" "systemId"`.
// Unicode case folding would also match `ſYSTEM`.
// eslint-disable-next-line require-unicode-regexp
const DOCTYPE = /^\s*([^\s[]+)(?:\s+(?:PUBLIC\s+("[^"]*"|'[^']*')|SYSTEM)\s+("[^"]*"|'[^']*'))?/i;

// https://html.spec.whatwg.org/multipage/xhtml.html#parsing-xhtml-documents
const htmlEntityPublicIds = new Set([
  "-//W3C//DTD XHTML 1.0 Transitional//EN",
  "-//W3C//DTD XHTML 1.1//EN",
  "-//W3C//DTD XHTML 1.0 Strict//EN",
  "-//W3C//DTD XHTML 1.0 Frameset//EN",
  "-//W3C//DTD XHTML Basic 1.0//EN",
  "-//W3C//DTD XHTML 1.1 plus MathML 2.0//EN",
  "-//W3C//DTD XHTML 1.1 plus MathML 2.0 plus SVG 1.1//EN",
  "-//W3C//DTD MathML 2.0//EN",
  "-//WAPFORUM//DTD XHTML Mobile 1.0//EN",
  "-//WAPFORUM//DTD XHTML Mobile 1.1//EN",
  "-//WAPFORUM//DTD XHTML Mobile 1.2//EN",
]);
const htmlEntities = { __proto__: null, ...characterEntities };

function parseDocType(globalObject, ownerDocument, dt) {
  const match = DOCTYPE.exec(dt);
  if (!match) {
    throw DOMException.create(globalObject, ["Missing doctype name.", "SyntaxError"]);
  }

  const [, name, publicId, systemId] = match;
  return DocumentType.createImpl(globalObject, [], {
    ownerDocument,
    name,
    publicId: publicId === undefined ? "" : publicId.slice(1, -1),
    systemId: systemId === undefined ? "" : systemId.slice(1, -1),
  });
}

function isHTMLTemplateElement(element) {
  return element.localName === "template" && element.namespaceURI === HTML_NS;
}

function createParser(rootNode, globalObject, saxesOptions, onScript, signal) {
  const parser = new SaxesParser({
    ...saxesOptions,
    // Browsers always have namespace support.
    xmlns: true,
    // We force the parser to treat all documents (even documents declaring themselves to be XML 1.1 documents) as XML
    // 1.0 documents. See https://github.com/jsdom/jsdom/issues/2677 for a discussion of the stakes.
    defaultXMLVersion: "1.0",
    forceXMLVersion: true,
  });
  const openStack = [rootNode];

  function on(event, handler) {
    if (signal === undefined) {
      parser.on(event, handler);
    } else {
      parser.on(event, (data) => {
        handler(data);
        // Saxes has no pause operation. Aborting from author callbacks must unwind its current write before
        // another token is inserted; the document parser catches this signal's abort reason below.
        signal.throwIfAborted();
      });
    }
  }

  function getOwnerDocument() {
    const currentElement = openStack[openStack.length - 1];

    return isHTMLTemplateElement(currentElement)
      ? currentElement._templateContents._ownerDocument
      : currentElement._ownerDocument;
  }

  function appendChild(child) {
    const parentElement = openStack[openStack.length - 1];

    if (isHTMLTemplateElement(parentElement)) {
      parentElement._templateContents._insert(child, null);
    } else {
      parentElement._insert(child, null);
    }
  }

  on(
    "text",
    saxesOptions.fragment
      ? // In a fragment, all text events produced by saxes must result in a text
        // node.
        (data) => {
          const ownerDocument = getOwnerDocument();
          appendChild(Text.createImpl(globalObject, [], { data, ownerDocument }));
        }
      : // When parsing a whole document, we must ignore those text nodes that are
        // produced outside the root element. Saxes produces events for them,
        // but DOM trees do not record text outside the root element.
        (data) => {
          if (openStack.length > 1) {
            const ownerDocument = getOwnerDocument();
            appendChild(Text.createImpl(globalObject, [], { data, ownerDocument }));
          }
        },
  );

  on("cdata", (data) => {
    const ownerDocument = getOwnerDocument();
    appendChild(CDATASection.createImpl(globalObject, [], { data, ownerDocument }));
  });

  on("opentag", (tag) => {
    const { local: tagLocal, attributes: tagAttributes } = tag;

    const ownerDocument = getOwnerDocument();
    const tagNamespace = tag.uri === "" ? null : tag.uri;
    const tagPrefix = tag.prefix === "" ? null : tag.prefix;
    const isValue = tagAttributes.is === undefined ? null : tagAttributes.is.value;

    const elem = createElement(ownerDocument, tagLocal, tagNamespace, tagPrefix, isValue, true);
    if (tagLocal === "style" && tagNamespace === HTML_NS) {
      elem._markAsParserInserted(saxesOptions.fragment ? null : rootNode._ownerDocument);
    }

    // https://html.spec.whatwg.org/multipage/xhtml.html#parsing-xhtml-documents
    if (tagLocal === "script" && tagNamespace === HTML_NS) {
      const document = rootNode._ownerDocument;
      elem._initializeFromParser(document);
      if (saxesOptions.fragment) {
        elem._markAsAlreadyStarted();
      }
    }

    for (const key of Object.keys(tagAttributes)) {
      const { prefix, local, uri, value } = tagAttributes[key];
      attributes.setAttributeValue(
        elem,
        local,
        value,
        prefix === "" ? null : prefix,
        uri === "" ? null : uri,
      );
    }
    if (tagLocal === "link" && tagNamespace === HTML_NS && !saxesOptions.fragment) {
      elem._markAsParserInserted(rootNode._ownerDocument);
    }

    appendChild(elem);
    openStack.push(elem);
  });

  on("closetag", () => {
    const elem = openStack.pop();
    elem._htmlElementChildrenParsedSteps?.();
    if (elem.localName === "script" && elem.namespaceURI === HTML_NS && onScript !== undefined) {
      onScript(elem);
    }
  });

  on("comment", (data) => {
    const ownerDocument = getOwnerDocument();
    appendChild(Comment.createImpl(globalObject, [], { data, ownerDocument }));
  });

  on("processinginstruction", ({ target, body }) => {
    const ownerDocument = getOwnerDocument();
    appendChild(
      ProcessingInstruction.createImpl(globalObject, [], { target, data: body, ownerDocument }),
    );
  });

  on("doctype", (dt) => {
    const ownerDocument = getOwnerDocument();
    const doctype = parseDocType(globalObject, ownerDocument, dt);
    appendChild(doctype);

    const entityMatcher = /<!ENTITY\s+(\S+)\s+("[^"]*"|'[^']*')\s*>/gv;
    let result;
    while ((result = entityMatcher.exec(dt))) {
      const [, name, value] = result;
      if (!(name in parser.ENTITIES)) {
        parser.ENTITIES[name] = value.slice(1, -1);
      }
    }

    if (htmlEntityPublicIds.has(doctype.publicId)) {
      // Put `htmlEntities` in the prototype so that `<!ENTITY>`s take precedence over them.
      Object.setPrototypeOf(parser.ENTITIES, htmlEntities);
    }
  });

  on("error", (err) => {
    throw DOMException.create(globalObject, [err.message, "SyntaxError"]);
  });

  return parser;
}

function parseFragment(markup, contextElement) {
  const { _globalObject, _ownerDocument } = contextElement;

  const fragment = DocumentFragment.createImpl(_globalObject, [], {
    ownerDocument: _ownerDocument,
  });

  // Only parseFragment needs resolvePrefix per the saxes documentation:
  // https://github.com/lddubeau/saxes#parsing-xml-fragments
  const parser = createParser(fragment, _globalObject, {
    fragment: true,
    resolvePrefix(prefix) {
      // saxes wants undefined as the return value if the prefix is not defined, not null.
      return contextElement.lookupNamespaceURI(prefix) || undefined;
    },
  });

  parser.write(markup).close();

  return fragment;
}

function parseIntoDocument(markup, ownerDocument) {
  const { _globalObject } = ownerDocument;

  const parser = createParser(
    ownerDocument,
    _globalObject,
    {
      fileName: ownerDocument.location && ownerDocument.location.href,
    },
    (script) => script._prepare(),
  );

  parser.write(markup).close();

  return ownerDocument;
}

// https://html.spec.whatwg.org/multipage/xhtml.html#parsing-xhtml-documents
class XMLDocumentParser {
  #ownerDocument;
  #signal;
  #onEnd;
  #onError;
  #parser;
  #pendingScript;
  #scriptTagPending = false;
  #stopped = false;

  constructor(ownerDocument, { signal, onEnd, onError }) {
    this.#ownerDocument = ownerDocument;
    this.#signal = signal;
    this.#onEnd = onEnd;
    this.#onError = onError;
    this.#parser = createParser(
      ownerDocument,
      ownerDocument._globalObject,
      {
        fileName: ownerDocument.URL,
      },
      (script) => {
        this.#scriptTagPending = false;
        this.#pendingScript = script._prepare(this.#signal);
      },
      signal,
    );
  }

  get stopped() {
    return this.#stopped;
  }

  end(markup) {
    this.#pump(markup);
  }

  #reportError(error) {
    this.#stopped = true;
    this.#onError(error);
    this.#onEnd();
  }

  #pump(markup, position = 0) {
    try {
      while (!this.#signal.aborted && position < markup.length) {
        // A script can end with either an end tag or an empty-element tag, including a namespace prefix.
        // Keep yielding at `>` until saxes closes the script; quoted attributes and CDATA can contain false matches.
        let delimiter = -1;
        if (!this.#scriptTagPending) {
          const candidate = /<\/?(?:[^\t\n\r <>\/:]+:)?script(?=[\t\n\r \/>])/gv;
          candidate.lastIndex = position;
          const match = candidate.exec(markup);
          if (match !== null) {
            this.#scriptTagPending = true;
            delimiter = markup.indexOf(">", match.index);
          }
        } else {
          delimiter = markup.indexOf(">", position);
        }
        const end = delimiter === -1 ? markup.length : delimiter + 1;
        this.#parser.write(markup.slice(position, end));
        position = end;
        if (this.#pendingScript !== undefined) {
          const execution = this.#ownerDocument._runParsingBlockingScript(
            this.#pendingScript,
            this.#signal,
          );
          this.#pendingScript = undefined;
          if (execution !== undefined) {
            execution
              .then(() => this.#pump(markup, end))
              .catch((error) => this.#reportError(error));
            return;
          }
        }
      }
      if (!this.#signal.aborted) {
        this.#parser.close();
        this.#stopped = true;
        this.#onEnd();
      }
    } catch (error) {
      if (!this.#signal.aborted || error !== this.#signal.reason) {
        throw error;
      }
    }
  }
}

module.exports = {
  parseFragment,
  parseIntoDocument,
  XMLDocumentParser,
};
