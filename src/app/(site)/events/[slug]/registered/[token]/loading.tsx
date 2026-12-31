import { Bone, Loading } from "@/components/skeletons";

export default function RegisteredLoading() {
  return (
    <Loading className="container-x max-w-xl py-12">
      <div className="card space-y-4">
        <Bone className="h-6" />
        <Bone className="h-14 w-14 !rounded-full" />
        <Bone className="h-7 w-3/4" />
        <Bone className="h-4 w-1/2" />
        {Array.from({ length: 4 }, (_, i) => <Bone key={i} className="h-5" />)}
      </div>
    </Loading>
  );
}
