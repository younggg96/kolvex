import Page, { generateMetadata as metadataForPage } from "@/app/(public)/daily/[day]/page";
type Props = { params: { day: string } };
export function generateMetadata({ params }: Props) {
  return metadataForPage({ params: { ...params, english: true } });
}
export default function EnglishPage({ params }: Props) {
  return <Page params={{ ...params, english: true }} />;
}
export async function generateStaticParams() {
  return [];
}
