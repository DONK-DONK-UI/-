"""Final candidate status reconciliation; this is not a safety validator."""
from .status_gate import reconcile_candidate_status

__all__ = ["reconcile_candidate_status"]
