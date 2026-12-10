export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const mod = await import("sanitize-html");
    const sanitize = (mod.default ?? mod) as (html: string) => string;
    return Response.json({ ok: true, html: sanitize("<p>hello</p>") });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : null,
      },
      { status: 500 },
    );
  }
}
