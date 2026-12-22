#!/bin/bash
# Лише читання: що віддають публічні DNS для SK і BK після перемикання.
for r in 8.8.8.8 1.1.1.1 9.9.9.9 208.67.222.222; do for h in smart-keys.com.ua www.smart-keys.com.ua buykey.com.ua; do echo "$r $h $(dig +short +time=3 @$r $h A 2>/dev/null | tr '\n' ' ' || nslookup $h $r | tail -2)"; done; done
dig +noall +answer smart-keys.com.ua A @ns1.adm.tools 2>/dev/null; dig +short NS smart-keys.com.ua 2>/dev/null
