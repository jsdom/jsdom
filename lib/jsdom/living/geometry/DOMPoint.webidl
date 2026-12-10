// https://drafts.csswg.org/geometry/#dompoint

// SVG 2 defines `SVGPoint` separately. https://github.com/w3c/svgwg/pull/1143
[Exposed=(Window,Worker),
 Serializable]
interface DOMPoint : DOMPointReadOnly {
    constructor(optional unrestricted double x = 0, optional unrestricted double y = 0,
            optional unrestricted double z = 0, optional unrestricted double w = 1);

    [NewObject, WebIDL2JSCallWithGlobal] static DOMPoint fromPoint(optional DOMPointInit other = {});

    inherit attribute unrestricted double x;
    inherit attribute unrestricted double y;
    inherit attribute unrestricted double z;
    inherit attribute unrestricted double w;
};
