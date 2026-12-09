import sanitizeHtml from "sanitize-html";
import { textToHtml } from "@/lib/utils";

/**
 * Inbound HTML is untrusted. We keep readable formatting, drop scripts,
 * styles, forms, iframes and remote images (tracking pixels), and force
 * safe link attributes.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "br",
    "div",
    "span",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "ul",
    "ol",
    "li",
    "blockquote",
    "a",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "pre",
    "code",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th",
  ],
  allowedAttributes: {
    a: ["href", "title", "rel", "target"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", {
      rel: "noopener noreferrer nofollow",
      target: "_blank",
    }),
    img: () => ({ tagName: "span", attribs: {}, text: "[画像は安全のため非表示]" }),
  },
};

export function sanitizeInboundHtml(html: string | undefined, text: string): string {
  if (!html || !html.trim()) return textToHtml(text);
  const clean = sanitizeHtml(html, OPTIONS).trim();
  if (!clean) return textToHtml(text);
  return clean;
}
