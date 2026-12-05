import { createFileRoute } from "@tanstack/react-router";
import { Studio } from "@/components/studio/Studio";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Question Studio — Paper prototype" }] }),
  component: Studio,
});

