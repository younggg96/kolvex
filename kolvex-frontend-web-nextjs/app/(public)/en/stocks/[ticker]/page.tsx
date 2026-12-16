import Page, { generateMetadata as metadataForPage } from "@/app/(public)/stocks/[ticker]/page";
type Props = { params: { ticker: string; page?: string } };
export function generateMetadata({ params }: Props) {
  return metadataForPage({ params: { ...params, english: true } });
}
export default function EnglishPage({ params }: Props) {
  return <Page params={{ ...params, english: true }} />;
}
export async function generateStaticParams() {
  return [];
}
