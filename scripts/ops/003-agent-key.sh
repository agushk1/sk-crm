# Ключ доступу Claude до API CRM: у репозиторії лише його хеш
grep -q '^AGENT_KEY_SHA256=' /opt/crm/.env && sed -i 's/^AGENT_KEY_SHA256=.*/AGENT_KEY_SHA256=bac81dd65e1f96a247aca12b08ae1d54520bebe4c1f5cda8c0e6baf05f7dc856/' /opt/crm/.env || echo 'AGENT_KEY_SHA256=bac81dd65e1f96a247aca12b08ae1d54520bebe4c1f5cda8c0e6baf05f7dc856' >> /opt/crm/.env
systemctl restart crm && echo ok
