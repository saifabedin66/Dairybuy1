import { BrandLogo } from "@/components/brand/BrandLogo";

type WordmarkProps = {
  className?: string;
  as?: "span" | "div";
  tone?: "default" | "inverse";
};

export function Wordmark({
  className = "",
  as: Tag = "span",
  tone = "default",
}: WordmarkProps) {
  return (
    <Tag className={`inline-flex items-center ${className}`.trim()}>
      <BrandLogo tone={tone} />
    </Tag>
  );
}
