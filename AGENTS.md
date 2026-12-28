<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Never use supabaseAdmin (service key) in app code; privileged steps go through SECURITY DEFINER RPCs called with the user's client — the key is absent on the live Cloudflare site.
- Periodic Montessori reports are separate from lesson assessments; store stable activity codes in `periodic_reports.levels` and merge patches atomically, so concurrent teacher input does not overwrite other activities.
- Report activities are resolved per classroom and period: `periodic_template_sections` stores only edited sections, `resolveTemplate` falls back to earlier periods and then `periodic-template.ts` — so editing a later period never changes issued reports.
- Teacher input of lesson assessments writes `performance_level` and `growth_level` together (one shape); reports keep reading them as two scales, so both columns stay.
