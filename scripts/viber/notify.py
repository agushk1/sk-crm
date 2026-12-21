#!/usr/bin/python3
# Сервер сповіщень робочого столу для Viber Desktop на сервері: кожне сповіщення
# (новий лист у чаті: заголовок = ім'я/чат, текст = повідомлення) -> CRM /hooks/viber.
# Запускається всередині того ж dbus-run-session, що й Viber (див. viber-run.sh).
import dbus, dbus.service, dbus.mainloop.glib, json, os, time, urllib.request
from gi.repository import GLib

LOG = '/opt/viber-home/notify.log'
URL = 'http://127.0.0.1:%s/hooks/viber?key=%s' % (os.environ.get('PORT', '3000'), os.environ.get('HOOK_KEY', ''))

def log(*a):
    with open(LOG, 'a') as f: f.write(time.strftime('%F %T ') + ' '.join(str(x) for x in a) + '\n')

def post(d):
    try:
        r = urllib.request.Request(URL, data=json.dumps(d).encode(), headers={'Content-Type': 'application/json'})
        urllib.request.urlopen(r, timeout=10).read()
    except Exception as e: log('post error', e)

class Notifications(dbus.service.Object):
    def __init__(self, bus):
        self.n = 0
        dbus.service.Object.__init__(self, dbus.service.BusName('org.freedesktop.Notifications', bus), '/org/freedesktop/Notifications')
    @dbus.service.method('org.freedesktop.Notifications', in_signature='', out_signature='as')
    def GetCapabilities(self): return ['body', 'actions', 'persistence']
    @dbus.service.method('org.freedesktop.Notifications', in_signature='', out_signature='ssss')
    def GetServerInformation(self): return ('crm-notify', 'smart-keys', '1.0', '1.2')
    @dbus.service.method('org.freedesktop.Notifications', in_signature='u', out_signature='')
    def CloseNotification(self, nid): pass
    @dbus.service.method('org.freedesktop.Notifications', in_signature='susssasa{sv}i', out_signature='u')
    def Notify(self, app, rid, icon, summary, body, actions, hints, timeout):
        self.n += 1
        log('notify', json.dumps({'app': str(app), 'summary': str(summary), 'len': len(body), 'hints': [str(k) for k in hints.keys()]}, ensure_ascii=False))
        name, text = str(summary).strip(), str(body).strip()
        if name and text:
            post({'phone': name, 'name': name, 'text': text, 'id': 'n%d-%d' % (int(time.time() * 1000), self.n), 'via': 'desktop'})
        return self.n

dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
Notifications(dbus.SessionBus())
log('started')
GLib.MainLoop().run()
