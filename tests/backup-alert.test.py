import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('backup_alert', Path(__file__).resolve().parents[1] / 'ops/backup/notify-backup-failure.py')
alert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alert)


class BackupAlertTest(unittest.TestCase):
    def test_success_and_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'alert.json'
            config.write_text(json.dumps({'api_key': 'test-key', 'from': 'test@example.com', 'to': 'owner@example.com'}))
            with patch.object(alert, 'urlopen') as send:
                send.return_value.__enter__.return_value.status = 200
                alert.notify(config)
                request = send.call_args.args[0]
                self.assertEqual(json.loads(request.data)['to'], ['owner@example.com'])
                self.assertNotIn('test-key', request.data.decode())
                send.side_effect = OSError('network failure')
                with self.assertRaises(OSError):
                    alert.notify(config)
            config.write_text(json.dumps({'api_key': 'test-key', 'from': 'test@example.com', 'to': 'owner@example.com\nBcc: attacker'}))
            with self.assertRaises(ValueError):
                alert.notify(config)


if __name__ == '__main__':
    unittest.main()
