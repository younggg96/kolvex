import Page, { generateMetadata as metadataForPage } from "@/app/(public)/daily/page";
export function generateMetadata() {
  return metadataForPage({ params: { english: true } });
}
export default function EnglishPage() {
  return <Page params={{ english: true }} />;
}
