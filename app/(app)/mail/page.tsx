import { redirect } from "next/navigation";

export const runtime = "nodejs";

export default function MailIndexPage() {
  redirect("/mail/inbox");
}
