## Summary

<!-- What changed, and why? -->

## Scope

- [ ] Backend (Java)
- [ ] AI service (Python)
- [ ] Frontend (Angular)
- [ ] CI / DevOps / documentation
- [ ] Database migration or schema change

## Verification

- [ ] `mvn -B test` (backend-java)
- [ ] `pytest` (ai-service-python)
- [ ] `npx ng build --configuration production` (frontend-angular)
- [ ] `docker compose --env-file .env.example config --quiet`
- [ ] Manual smoke test (describe below)

## Migration / schema impact

<!-- Does this PR add or modify a Flyway migration or db/init.sql? List it here, or write "None". -->

## Notes

<!-- Screenshots, risks, rollout notes, or follow-ups. -->
