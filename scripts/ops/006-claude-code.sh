#!/bin/bash
# Claude Code на сервері (працює за підпискою Вадима через токен з `claude setup-token`)
npm install -g @anthropic-ai/claude-code 2>&1 | tail -3
which claude && claude --version
