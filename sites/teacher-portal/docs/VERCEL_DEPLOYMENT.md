# Vercel deployment

Set the Vercel project root directory to `sites/teacher-portal`. Use the Next.js framework and the `npm run build` script. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY` and `ENABLE_EXTERNAL_MODEL` in the Vercel project environment. Set `ENABLE_EXTERNAL_MODEL=true` only when the model has been configured. Keep the Gemini key server-side and do not put secrets in Git.

Configure the deployment origin and password-reset redirect in Supabase Auth URL settings; verify the deployed origin for your actual project. Test sign-in, source-library access, generation, review and export. Drafts support explicit account saves in Supabase and browser-local autosave. Public MCP must remain disabled until OAuth consent and resource-bound token issuance pass real client testing. The separate Python PDF extraction and embedding tools are not deployed by this portal build.

The Vercel Hobby plan has limits and is restricted to eligible personal, non-commercial use. Review Vercel, Supabase and model-provider quotas and terms before enabling usage.
