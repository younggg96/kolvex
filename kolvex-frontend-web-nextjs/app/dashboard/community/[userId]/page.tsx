import CommunityMemberPage from "@/components/community/CommunityMemberPage";

export default function Page({ params }: { params: { userId: string } }) {
  return <CommunityMemberPage userId={decodeURIComponent(params.userId)} />;
}
