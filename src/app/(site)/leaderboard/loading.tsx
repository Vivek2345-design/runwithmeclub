import { Bone, Loading } from "@/components/skeletons";

export default function LeaderboardLoading() {
  return (
    <Loading className="container-x py-14">
      <Bone className="h-4 w-28" />
      <Bone className="mt-3 h-10 w-64" />
      <Bone className="mb-6 mt-8 h-10 w-full max-w-md" />
      <div className="card space-y-4">{Array.from({ length: 7 }, (_, i) => <Bone key={i} className="h-11" />)}</div>
    </Loading>
  );
}
