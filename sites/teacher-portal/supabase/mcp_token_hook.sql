-- Only explicitly approved OAuth clients receive tokens for the MCP resource.
-- The private allowlist is managed by project administrators, not app users.
create schema if not exists private;
create table if not exists private.mcp_oauth_clients (
  client_id uuid primary key,
  resource text not null check (resource ~ '^https://[^/]+/mcp$')
);
alter table private.mcp_oauth_clients enable row level security;
revoke all on private.mcp_oauth_clients from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant select on private.mcp_oauth_clients to supabase_auth_admin;
create policy mcp_oauth_clients_auth_admin_read on private.mcp_oauth_clients
  for select to supabase_auth_admin using (true);

create or replace function public.mcp_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  claims jsonb := event -> 'claims';
  audience text;
begin
  -- OAuth refreshes also retain client_id. Password sessions do not have it.
  select resource into audience from private.mcp_oauth_clients
    where client_id::text = claims ->> 'client_id';
  if audience is not null then
    claims := jsonb_set(claims, '{aud}', to_jsonb(audience));
  end if;
  return jsonb_build_object('claims', claims);
end;
$$;
revoke all on function public.mcp_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.mcp_access_token_hook(jsonb) to supabase_auth_admin;
