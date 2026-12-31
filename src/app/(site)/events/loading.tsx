import { Bone, CardBones, Loading } from "@/components/skeletons";

export default function EventsLoading() {
  return (
    <Loading className="container-x py-14">
      <Bone className="h-4 w-20" />
      <Bone className="mt-3 h-10 w-72 max-w-full" />
      <Bone className="mb-8 mt-8 h-10 w-full max-w-xl" />
      <CardBones />
    </Loading>
  );
}
