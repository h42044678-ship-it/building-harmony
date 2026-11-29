import { createFileRoute } from "@tanstack/react-router";
import { AppHeader } from "@/components/AppHeader";
import { BuildingView } from "@/components/BuildingView";
import { MobileShell } from "@/components/MobileShell";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "عقاري — إدارة العمارة" }, { name: "description", content: "إدارة المستأجرين والإيجارات ومتابعة الرصيد المتاح في عقاري." },
    { property: "og:title", content: "عقاري — إدارة العمارة" }, { property: "og:description", content: "إدارة المستأجرين والإيجارات ومتابعة الرصيد المتاح في عقاري." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Index,
});

function Index() {
  return (
    <MobileShell>
      <AppHeader />
      <BuildingView />
    </MobileShell>
  );
}
