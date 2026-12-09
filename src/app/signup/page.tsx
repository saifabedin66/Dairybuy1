import { SignupForm } from "./SignupForm";

type SignupPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const nextPath = Array.isArray(params.next) ? params.next[0] ?? "" : params.next ?? "";
  return <SignupForm nextPath={nextPath} />;
}
