"""Sanitized publication cannot turn a skipped or failed delivery into success."""
import json
import unittest
from . import receipt
from .phases import LIMITS
from .test_readback_contract import fixture, SHA, CONTROLLER


def result():
    return {'schema_version':1,'kind':'delivery-phases','source_revision':SHA,'controller_revision':CONTROLLER,
            'status':'PASS','phases':[{'phase':name,'limit_seconds':limit,'status':'PASS','failure_code':None,
                                      'exit_code':None,'elapsed_seconds':1.0} for name,limit in LIMITS.items()],
            'readback':fixture()}


def outcomes(): return {key:'success' for key in receipt.STEPS}


class DeliveryReceiptTests(unittest.TestCase):
    def test_fresh_three_component_delivery_remains_pass_in_public_receipt(self):
        value=result()
        value['readback']['sources']['join-sound-processor']=SHA
        value['readback']['running_images']['join-sound-processor']='sha256:'+'3'*64
        output=receipt.build(outcomes(),value)
        self.assertEqual('PASS',output['status'])
        self.assertEqual('FRESH_READBACK_VERIFIED',output['remote_completion'])
        for field in ('sources','running_images'):
            incomplete=result()
            incomplete['readback'][field]['join-sound-processor']=value['readback'][field]['join-sound-processor']
            self.assertEqual('FAIL',receipt.build(outcomes(),incomplete)['status'])
        value['readback']['sources']['join-sound-processor']='b'*40
        self.assertEqual('FAIL',receipt.build(outcomes(),value)['status'])
        value['readback']['sources']['join-sound-processor']=SHA
        for field in ('sources','running_images'):
            value['readback'][field]['unknown-service']=value['readback'][field].pop('join-sound-processor')
        self.assertEqual('FAIL',receipt.build(outcomes(),value)['status'])

    def test_only_complete_successful_steps_and_fresh_readback_are_pass(self):
        value=receipt.build(outcomes(),result())
        self.assertEqual('PASS',value['status']); self.assertEqual('NOT_ASSERTED',value['human_approval'])
        self.assertEqual(SHA,value['delivery']['source_revision'])

    def test_skipped_failed_cancelled_missing_or_incomplete_steps_never_become_pass(self):
        for state in ('skipped','failure','cancelled','',None):
            states=outcomes(); states['producer']=state
            self.assertEqual('FAIL',receipt.build(states,result())['status'])
        for value in (None,{}, {**result(),'status':'FAIL'}, {**result(),'phases':[]}):
            self.assertEqual('FAIL',receipt.build(outcomes(),value)['status'])

    def test_private_extra_fields_errors_or_malformed_rows_are_not_republished(self):
        for mutation in ('extra','phase','code','body'):
            value=result()
            if mutation=='extra': value['private']='private-canary'
            if mutation=='phase': value['phases'][0]['phase']='private-canary'
            if mutation=='code': value['phases'][0]['failure_code']='private-canary'
            if mutation=='body': value['readback']['private']='private-canary'
            output=receipt.build(outcomes(),value)
            self.assertNotIn('canary',json.dumps(output)); self.assertEqual('FAIL',output['status'])

    def test_valid_failed_phase_is_retained_without_claiming_remote_process_stopped(self):
        value=result(); value.pop('readback'); value['status']='FAIL'; value['phases']=value['phases'][:3]
        value['phases'][-1].update(status='FAIL',failure_code='timeout')
        output=receipt.build(outcomes(),value)
        self.assertEqual('FAIL',output['status'])
        self.assertEqual('timeout',output['delivery']['phases'][-1]['failure_code'])
        self.assertEqual('UNKNOWN',output['remote_completion'])

    def test_validated_installer_subphase_survives_public_receipt_without_raw_error_text(self):
        value=result(); value.pop('readback'); value['status']='FAIL'
        value['phases']=value['phases'][:5]
        value['phases'][-1].update(status='FAIL',failure_code='installer_bundle_verification')
        output=receipt.build(outcomes(),value)
        self.assertEqual('installer_bundle_verification',output['delivery']['phases'][-1]['failure_code'])
        self.assertEqual('UNKNOWN',output['remote_completion'])
        self.assertNotIn('private-canary',json.dumps(output))
        for invalid in ('installer_private-canary','installer_bundle_verification'):
            malformed={**value,'phases':[dict(row) for row in value['phases']]}
            malformed['phases'][-1]['failure_code']=invalid
            if invalid == 'installer_bundle_verification':
                malformed['phases'][-1]['phase']='transfer_driver'
            self.assertEqual('FAIL',receipt.build(outcomes(),malformed)['status'])

    def test_public_producer_authority_rejects_extra_private_fields_or_loose_names(self):
        from .test_producer_artifacts import fixtures
        from .producer_artifacts import select
        run,document=fixtures(); value=select(123,run,document,'owner/repo',True)
        self.assertEqual(value,receipt.authority(value))
        for field,change in [('private','private-canary'),('name','server-latest'),('run_id',True),('digest',None)]:
            invalid={**value,field:change}
            with self.subTest(field=field),self.assertRaises(ValueError): receipt.authority(invalid)

    def test_voice_diagnostic_survives_private_receipt_and_delivery_validation(self):
        from tools.release.install.diagnostics import failure_response
        from .transfer import install_response
        from .phases import Phases, PhaseFailed

        stage = 'voice_after_switch_missing'
        raw = json.dumps(failure_response(stage, 2)).encode()
        phases = Phases(SHA, CONTROLLER)
        for name in tuple(LIMITS)[:4]:
            phases.run_operation(name, lambda timeout: None)
        with self.assertRaises(PhaseFailed):
            phases.run_operation('remote_install', lambda timeout: raw, validator=install_response)
        value = phases.failure()
        public = receipt.build(outcomes(), value)
        self.assertEqual(public['status'], 'FAIL')
        row = public['delivery']['phases'][-1]
        self.assertEqual((row['failure_code'], row['affected_sessions']), ('installer_' + stage, 2))
        for count in (True, -1, 0, 'private', 10001):
            value['phases'][-1]['affected_sessions'] = count
            self.assertNotIn('delivery', receipt.build(outcomes(), value))
