// https://drafts.csswg.org/geometry/#domrectlist
[Exposed=Window]
interface DOMRectList {
    readonly attribute unsigned long length;
    [WebIDL2JSValueAsUnsupported=_null] getter DOMRect? item(unsigned long index);
};
