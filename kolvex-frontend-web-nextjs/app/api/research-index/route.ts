import { getPublicResearchList } from "@/lib/publicContent";
export const revalidate = 600;
export async function GET() {
  const data = await getPublicResearchList(0, 100);
  const items = [...data.items];
  for (let offset = 100; offset < data.total; offset += 100) {
    const page = await getPublicResearchList(offset, 100);
    if (!page.items.length) throw new Error("Incomplete index");
    items.push(...page.items);
  }
  return Response.json(items);
}
