import Page, { generateMetadata as metadataForPage } from "@/app/(public)/research/page";
type Props = { params: { page?: string } };
export function generateMetadata({ params }: Props) {
  return metadataForPage({ params: { ...params, english: true } });
}
export default function EnglishPage({ params }: Props) {
  return <Page params={{ ...params, english: true }} />;
}
