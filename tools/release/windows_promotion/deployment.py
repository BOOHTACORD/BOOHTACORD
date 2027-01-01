"""Verify retained deployment evidence without presenting an old ACK as fresh now."""
import hashlib
import json
from pathlib import Path
import re
import stat
import tempfile
import zipfile
from tools.release.delivery.artifact_download import location, receive
from tools.release.delivery.receipt import authority, STEPS
from tools.release.delivery.provenance import validate as producer_source
from . import intent
from .installation import check, resolve, successful, timestamp


def proof(run,jobs,receipt,producer):
    intent.require(run.get('path')=='.github/workflows/deploy-production.yaml' and run.get('event')=='workflow_run'
        and run.get('head_branch')=='master' and run.get('status')=='completed' and run.get('conclusion')=='success'
        and run.get('repository',{}).get('full_name')==intent.REPOSITORY
        and run.get('head_repository',{}).get('full_name')==intent.REPOSITORY)
    job = successful(run, jobs)
    intent.require(receipt.get('kind')=='production-delivery' and receipt.get('status')=='PASS'
        and receipt.get('remote_completion')=='FRESH_READBACK_VERIFIED'
        and receipt.get('stages')=={name:'success' for name in STEPS})
    source=producer_source(producer,intent.REPOSITORY)
    record=authority(receipt['producer']);intent.require(record['source_revision']==source
        and record['run_id']==producer['id'] and record['run_attempt']==producer['run_attempt'])
    delivery=receipt['delivery'];ack=delivery['readback']
    sources=ack.get('sources');images=ack.get('running_images')
    components=set(sources) if isinstance(sources,dict) else set()
    intent.require(components in ({'api','web'},{'api','web','join-sound-processor'})
        and sources=={name:source for name in components} and isinstance(images,dict) and set(images)==components
        and all(isinstance(value,str) and re.fullmatch(r'sha256:[0-9a-f]{64}',value) for value in images.values()))
    intent.require(delivery['status']=='PASS' and delivery['source_revision']==source and ack['status']=='PASS'
        and ack['source_revision']==source
        and ack['health']=='PASS' and ack['persistent_volumes']=='PASS')
    check(delivery.get('controller_revision') == ack.get('controller_revision') == run['head_sha'],
          'different_install_controller')
    checked = timestamp(ack.get('checked_at'))
    check((checked - timestamp(job['started_at'])).total_seconds() >= -30
          and (checked - timestamp(job['completed_at'])).total_seconds() <= 30, 'ack_outside_install')
    return {'status':'PASS','source_revision':source,'run_id':run['id'],'run_attempt':run['run_attempt'],
        'install_attempt':job['run_attempt'],'install_job_id':job['id'],
        'url':f'https://github.com/{intent.REPOSITORY}/actions/runs/{run["id"]}',
        'producer_url':f'https://github.com/{intent.REPOSITORY}/actions/runs/{producer["id"]}',
        'acknowledgement':'ARCHIVED_VERIFIED_DEPLOYMENT','checked_at':ack['checked_at']}


def receipt(api, run, jobs):
    value=api.read(f'/actions/runs/{run["id"]}/artifacts?per_page=100')
    rows=value['artifacts'];intent.require(value['total_count']==len(rows) and len(rows)<=100)
    row, job = resolve(api, run, jobs, rows)
    owner = row.get('workflow_run', {})
    check(type(row.get('id')) is int and row['id'] > 0, 'invalid_install_artifact')
    check(row.get('expired') is False and type(row.get('size_in_bytes')) is int and 0<row['size_in_bytes']<=131072
        and re.fullmatch('sha256:[0-9a-f]{64}',row.get('digest','')) and owner.get('id')==run['id']
        and owner.get('repository_id')==run['repository']['id'] and owner.get('head_repository_id')==run['repository']['id']
        and owner.get('head_sha')==run['head_sha'] and owner.get('head_branch')=='master', 'foreign_or_invalid_install_artifact')
    with tempfile.TemporaryDirectory(prefix='windows-promotion-receipt-') as name:
        path=Path(name).resolve()/'artifact.zip'
        receive(location(row['id'],api.token),path,row['size_in_bytes'])
        check('sha256:'+hashlib.sha256(path.read_bytes()).hexdigest()==row['digest'], 'install_digest_mismatch')
        with zipfile.ZipFile(path) as archive:
            items=archive.infolist();intent.require(len(items)==1)
            item=items[0]
            intent.require(item.filename=='receipt.json' and 0<item.file_size<=65536 and not item.flag_bits&1
                and item.compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED)
                and stat.S_IFMT(item.external_attr>>16) in (0,stat.S_IFREG))
            return json.loads(archive.read(item)), job
