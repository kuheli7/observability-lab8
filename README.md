# observability-lab8

Prometheus, Alertmanager and Grafana around a small Node.js app (a college fest registration API), run with Docker Compose.

| Service | URL | What it does |
|---|---|---|
| fest-app | http://localhost:8081 | the app, with metrics on `/metrics` |
| loadgen | - | sends about 5 requests per second to the app |
| Prometheus | http://localhost:9090 | scrapes the app, node-exporter, itself and Alertmanager every 5 s and evaluates the alert rules |
| Alertmanager | http://localhost:9093 | sends warnings to dev-team and critical alerts to on-call |
| Grafana | http://localhost:3001 | the "Fest App - Service Overview" dashboard, provisioned from files |
| Mailpit | http://localhost:8025 | a local inbox that catches the alert emails |

```
echo GRAFANA_ADMIN_PASSWORD=choose-one > .env
docker compose up -d --build
```

Make the alerts fire:

```
curl -X POST "localhost:8081/admin/fault?error_rate=0.2&delay_ms=800"   # errors and slow responses
curl -X POST localhost:8081/admin/fault/reset
docker compose stop fest-app                                            # FestAppDown (critical)
```

The alert rules are unit tested with `promtool test rules` (see `prometheus/tests/alerts_test.yml`), and the GitHub Actions workflow runs those tests on every push.
