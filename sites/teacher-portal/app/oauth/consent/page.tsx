import { OAuthConsent } from "../../components/OAuthConsent";

export default async function OAuthConsentPage({searchParams}:{searchParams:Promise<{authorization_id?:string|string[]}>}) {
  const value=(await searchParams).authorization_id;
  return <OAuthConsent authorizationId={typeof value === "string" ? value : ""}/>;
}
