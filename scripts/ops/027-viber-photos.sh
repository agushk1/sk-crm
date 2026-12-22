#!/bin/bash
# Фото з Viber за сьогодні - у теку медіа CRM, щоб Claude міг їх прочитати (/api/agent/media)
find /opt/viber-home -type f -newermt '-8 hours' \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' \) -size +20k -printf '%TT %s %p\n' 2>/dev/null | sort | tail -n 30
OUT=/opt/crm/data/media/viber-ops; mkdir -p $OUT
find /opt/viber-home -type f -newermt '-8 hours' \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' \) -size +20k -not -path '*/QtWebEngine/*' -exec cp {} $OUT/ \; ; chown -R crm:crm $OUT; ls -la $OUT
