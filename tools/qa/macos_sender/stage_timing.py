"""Time budgets for the existing short probe and the isolated #666 soak."""
from dataclasses import dataclass


@dataclass(frozen=True)
class StageTiming:
    steady_seconds: int
    publish_seconds: int
    observer_timeout_seconds: int
    warmup_seconds: int = 30


def stage_timing(soak, *, functional=False, metadata=False, metadata_fault=False):
    if soak:
        if functional or metadata or metadata_fault:
            raise ValueError('Five-minute steady runs require a separate non-fault stage case')
        return StageTiming(300, 360, 460)
    return StageTiming(60, 16 if functional else 120 if metadata else 110, 185)
