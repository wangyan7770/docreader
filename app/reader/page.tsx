import { Suspense } from "react";
import Reader from "@/components/Reader";

export default function ReaderPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: 40, textAlign: "center", color: "#9aa0a6" }}>
          加载中…
        </div>
      }
    >
      <Reader />
    </Suspense>
  );
}
