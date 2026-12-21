import Page, { generateMetadata as metadataForPage } from "@/app/(public)/research/[id]/page";
type Props = { params: { id: string } };
export function generateMetadata({ params }: Props) {
  return metadataForPage({ params: { ...params, english: true } });
}
export default function EnglishPage({ params }: Props) {
  return <Page params={{ ...params, english: true }} />;
}
// Render each report on first visit, then serve it from the ISR cache.
export async function generateStaticParams() {
  return [];
}
