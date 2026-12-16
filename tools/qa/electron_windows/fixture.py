"""The existing dedicated native fixture, with the unchanged Vue bundle served."""
from tools.qa.voice_recovery.stack import Stack as NativeStack
from tools.qa.client_lifecycle.services import read_only_directory_mount


class Stack(NativeStack):
    def proxy_config(self):
        value = super().proxy_config()
        before, ending = value.rsplit('\n}', 1)
        return before + '''
 handle /_qa880/pattern {
  root * /qa880
  rewrite * /pattern.html
  file_server
 }
 handle {
  root * /qa-web
  try_files {path} /index.html
  file_server
 }
}''' + ending

    def container(self, role, image, *args, **options):
        if role == 'proxy':
            args = (*args, *read_only_directory_mount(self.root/'clients/web/dist', '/qa-web'),
                    *read_only_directory_mount(self.work, '/qa880'))
        return super().container(role, image, *args, **options)
