import Page, { generateMetadata as metadataForPage } from "@/app/(public)/valuation/page";
export function generateMetadata() {
  return metadataForPage({ params: { english: true } });
}
export default function EnglishPage() {
  return <Page params={{ english: true }} />;
}
