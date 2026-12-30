# Polyagent's vision

**English** · [Français](../vision.md)

> Lead a team of AI agents by the verified result, not by the diff.

This page is a filter: every new feature idea goes through the criteria below before entering
the [roadmap](../roadmap.md) (in French). The prototype's original plan is in
[`plan-multi-ide-ia.md`](../plan-multi-ide-ia.md) (in French).

## Who it is for

- First for one person, on their own machine, who has several agents working at once.
- Then, as open source, for anyone who wants to lead agents without reading every line of code:
  developer, project manager, designer, lawyer.

## What sets Polyagent apart

1. **The visible result.** The architecture diagram, the file and the live preview are linked
   both ways: you see what an agent changed and where it is.
2. **A guarantee.** The preview only shows the last version that compiles. Errors and conflicts
   go back to the agent on their own.
3. **Business teams.** A developer does not necessarily know the business of the software they
   write. Polyagent gives them business teams (legal, finance, design, marketing…) with a project
   lead, a validated plan and a report to the director, not just agents side by side.
4. **Understanding afterwards.** A step-by-step replay of each agent, diagram and preview
   included.
5. **Hands free.** Voice commands that act, with confirmation of risky actions.

## Business teams, supervised, and getting stronger

A business agent is not a business expert: it knows the general rules, not the project's, and
can be wrong with confidence. Supervision is what makes it useful.

- **Agents propose, sources justify, the person decides.** A business decision cites where it
  comes from: a legal text, a client document, or a decision of the person. Without a source, it
  stays “to validate”.
- **The business side writes the acceptance criteria.** For each task, the business team says
  what must be true at the end; developers code, the build and the tests check it.
- **A business reference per project**: glossary, rules, exceptions, decisions taken. Written by
  the business teams, read by the developers, corrected by the person.
- **A single contact**: the director presents the rules to approve and the disagreements to the
  person; the “Business” view only shows the approved rules.
- **Progress through corrections.** Each correction from the person feeds the role sheet through
  the skills coaches, and the test bench checks that the team does better afterwards.

## Principles

- **Local.** Nothing leaves the machine: no Polyagent account, no cloud relay, no telemetry.
  Service credentials (GitHub, Jira…) stay on the machine.
- **Safe by default.** An agent does not get full access unless it is given to it.
- **Simple.** Sensible defaults rather than pages of settings.
- **Verified.** Nothing is merged without a successful build and the person's approval.

## How a new feature is sorted

A feature enters the roadmap if it answers yes to these four questions:

1. Does it strengthen leading by the visible, verified result?
2. Does it stay local, with no account or mandatory third-party service?
3. Does it avoid opening a security risk, or does it address one?
4. Does it avoid adding settings, or hide behind a good default?

And a fifth for the order: **does real use call for it?** A pain met while using Polyagent comes
before a feature seen elsewhere.

## What Polyagent is not

- **Not an Orca clone.** [Orca](https://github.com/stablyai/orca) launches many agents,
  everywhere (mobile, SSH, cloud), with many integrations. Polyagent does not chase its feature
  list: it takes those that pass the criteria, and focuses on control of the result.
- **Not an online service.** Access from a phone goes through the local network or your own
  tunnel, not through a third-party relay.
- **Not a team tool** for now: one person per instance.

## Priorities (November 2026)

1. **Stabilise**: Windows, agents' status hooks, the worktree setup script, the agents' sandbox.
2. **Agile project management**: a board (backlog, kanban, sprints) linked to the validated plan
   and the project lead, local first, then connected to Jira (Cloud and Server / Data Center). A
   card carries the acceptance criteria written by the business side, and only reaches “done”
   with a green build.
3. **Business teams**: mandatory sources, a business reference per project, supervision per
   team.
4. **Alongside, because small**: mobile as a PWA with notifications, themes.
5. **The rest waits** until use calls for it.

Status on 17 November 2026: priorities 1 to 4 are done (ADR 0048 to 0054),
except the agents' sandbox. Details are in the [roadmap](../roadmap.md) (in French).
