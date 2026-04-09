# API仕様 (MVP)

## Auth
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/me`

## Projects
- `GET /api/projects`
  - query: `q`, `category`, `minCommitment`, `maxCommitment`, `budgetMin`, `budgetMax`, `deadlineBefore`, `status`
- `POST /api/projects`
- `GET /api/projects/:id`
- `PATCH /api/projects/:id`
- `POST /api/projects/:id/complete`

## Applications
- `POST /api/projects/:id/applications`
  - body: `message`, `commitmentLevel`, `availableHoursPerWeek`
- `GET /api/projects/:id/applications`
- `POST /api/applications/:id/accept`
- `POST /api/applications/:id/reject`

## Room (message/task)
- `GET /api/projects/:id/messages`
- `POST /api/projects/:id/messages`
- `GET /api/projects/:id/tasks`
- `POST /api/projects/:id/tasks`
- `PATCH /api/tasks/:taskId`

## Reviews & Reports
- `POST /api/projects/:id/reviews`
- `POST /api/reports`

## Advice Market
- `GET /api/advisors`
- `POST /api/advice/sessions`
  - body: `type(ai|human)`, `projectId`, `advisorId?`, `title`, `promptContext`
- `POST /api/advice/sessions/:id/checkout`
- `GET /api/advice/sessions/:id`
- `POST /api/advice/sessions/:id/messages`
- `POST /api/advice/sessions/:id/close`
- `POST /api/advice/sessions/:id/review`

## Validation rules
- commitment level is `1..10`
- project required commitment and application commitment are mandatory
- if applicant commitment < required commitment, response includes warning flag

## Error format
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "commitmentLevel must be between 1 and 10"
  }
}
```

## Agent / AI Device Integration
- `GET /api/agent/capabilities`
  - Returns action catalog for assistants and external AI devices
- `POST /api/agent`
  - Unified action endpoint (tool-like contract)
  - body: `action`, `actor`, `payload`
  - supported actions:
    - `project.search`
    - `project.create`
    - `application.create`
    - `advice.start`
    - `task.create`
  - auth (one of):
    - `Authorization: Bearer <AGENT_API_KEY>`
    - HMAC headers: `x-agent-timestamp`, `x-agent-nonce`, `x-agent-signature`, `x-agent-client-id`
  - rate limit:
    - 30 requests / minute / client
    - returns `429` + `Retry-After`
  - high commitment project rule:
    - if `action=project.create` and `payload.requiredCommitmentLevel >= 8`
    - first call returns `409 CONFIRMATION_REQUIRED` with confirmation token
    - retry with `payload.confirmed=true` and `payload.confirmationToken`
  - content type/body limits:
    - `Content-Type: application/json`
    - body size <= 64KB
  - replay protection:
    - HMAC mode requires `x-agent-nonce`
    - nonce reuse returns `409 REPLAY_DETECTED`
