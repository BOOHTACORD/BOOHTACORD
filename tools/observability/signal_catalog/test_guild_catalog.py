"""Guild setting events are conditional outcomes of one HTTP route."""
import unittest

from .build import build


class GuildSettingsCatalogTest(unittest.TestCase):
    def test_each_emitted_setting_has_one_source_bound_outcome(self):
        names = {
            'app.guild.name.updated',
            'app.guild.welcome_settings.updated',
            'app.guild.afk_settings.updated',
        }
        rows = [row for row in build()['signals'] if row['source_name'] in names]
        self.assertEqual(len(rows), len(names))
        self.assertEqual({row['source_name'] for row in rows}, names)
        for row in rows:
            with self.subTest(name=row['source_name']):
                name = row['source_name']
                self.assertEqual(row['exported_name'], [name, name + '.rejected', name + '.failed'])
                self.assertEqual(row['route'], 'PATCH /api/v1/admin/guild-settings')
                self.assertEqual(row['scenario'], 'admin')
                self.assertIn('backend/internal/observability/trace_http/guild_actions.go',
                              [source['path'] for source in row['producer']])
                self.assertIn('field-presence', row['frequency'])
                self.assertIn('fixed event name; no event body', row['attributes_or_labels'])
                self.assertEqual(row['delivery']['runtime_status'], 'NOT_RUN')
                panels = {'app.guild.name.updated': 78, 'app.guild.welcome_settings.updated': 79,
                          'app.guild.afk_settings.updated': 80}
                self.assertEqual(row['consumer_review']['category'], 'declared_consumer')
                self.assertIn(panels[name], [c.get('panel') for c in row['consumers']
                                             if c.get('dashboard_uid') == 'boohtacord-traces'])
