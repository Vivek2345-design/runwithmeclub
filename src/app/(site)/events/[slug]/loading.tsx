"use client";

import { useParams } from "next/navigation";
import { ViewTransition } from "react";
import { Bone, Loading } from "@/components/skeletons";

export default function EventLoading() {
  const { slug } = useParams<{ slug: string }>();
  return (
    <Loading>
      <div className="container-x pt-6">
        <Bone className="h-4 w-24" />
        {/* Carries the event's name so the card that was clicked can grow into this shape. */}
        <ViewTransition name={`event-${slug}`} share="grow" default="none">
          <div className="skeleton mt-3 aspect-[1672/941] w-full !rounded-2xl" aria-hidden="true" />
        </ViewTransition>
      </div>
      <div className="container-x grid grid-cols-1 gap-8 py-10 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3"><Bone className="h-6 w-48" /><Bone className="h-4" /><Bone className="h-4 w-11/12" /><Bone className="h-4 w-4/5" /><Bone className="!mt-10 h-80" /></div>
        <Bone className="h-72" />
      </div>
    </Loading>
  );
}
