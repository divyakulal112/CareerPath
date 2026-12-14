"""Abstract base contract for future AI model providers."""

from abc import ABC, abstractmethod


class BaseAIProvider(ABC):
    """Interface that concrete AI provider integrations must implement."""

    provider_name: str

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True when required credentials and settings are present."""
        raise NotImplementedError
