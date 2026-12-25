"""
kg_hmc_numpy.py — NumPy algorithmic twin of kg_hmc.py.

Purpose: (1) no-JAX fallback so the engine's QFT kernel runs anywhere;
(2) validated reference implementation — the physics validation suite runs
this twin in CI environments without JAX, and the JAX module in production.
Both must agree on the exact-propagator invariant to within tolerance.
"""
import numpy as np


class NumpyKGHMCSampler:
    """HMC for 2D Klein-Gordon phi^4 — pure NumPy, identical algorithm."""

    def __init__(self, grid=16, mass=1.0, lam=0.0, dt=0.05, n_leapfrog=20, seed=42):
        self.grid = grid
        self.mass = mass
        self.lam = lam
        self.dt = dt
        self.n_leapfrog = n_leapfrog
        self.rng = np.random.default_rng(seed)
        self.phi = np.zeros((grid, grid))
        self.accepted = 0
        self.proposed = 0
        self.provenance = "derived"

    def _grad_action(self, phi):
        """Force = -grad S. For S = 1/2 phi(-Lap)phi + 1/2 m^2 phi^2 + lam phi^4:
        grad S = -Lap(phi) + m^2 phi + 4 lam phi^3, so
        -grad S = Lap(phi) - m^2 phi - 4 lam phi^3.
        NOTE: the mass term must ENTER with a minus inside the negated
        gradient — writing -(lap + m^2 phi) flips it and makes HMC unstable
        (exponential H divergence, 0% acceptance)."""
        lap = (
            np.roll(phi, 1, 0) + np.roll(phi, -1, 0) +
            np.roll(phi, 1, 1) + np.roll(phi, -1, 1) - 4.0 * phi
        )
        return lap - self.mass ** 2 * phi - 4.0 * self.lam * phi ** 3

    def _action(self, phi):
        lap = (
            np.roll(phi, 1, 0) + np.roll(phi, -1, 0) +
            np.roll(phi, 1, 1) + np.roll(phi, -1, 1) - 4.0 * phi
        )
        return 0.5 * np.sum(phi * (-lap)) + 0.5 * self.mass**2 * np.sum(phi**2) + self.lam * np.sum(phi**4)

    def _hmc_step(self):
        phi0 = self.phi
        pi0 = self.rng.standard_normal(phi0.shape)
        h0 = 0.5 * np.sum(pi0 ** 2) + self._action(phi0)

        phi, pi = phi0.copy(), pi0.copy()
        pi += 0.5 * self.dt * self._grad_action(phi)
        for step in range(self.n_leapfrog):
            phi = phi + self.dt * pi
            pi += (self.dt if step < self.n_leapfrog - 1 else 0.5 * self.dt) * self._grad_action(phi)

        h1 = 0.5 * np.sum(pi ** 2) + self._action(phi)
        dH = h0 - h1
        if self.rng.uniform() < np.exp(min(0.0, dH)):
            self.phi = phi
            self.accepted += 1
        self.proposed += 1

    def thermalize(self, n_sweeps=200):
        for _ in range(n_sweeps):
            self._hmc_step()
        return self

    def measure_propagator(self, n_samples=200, thinning=5):
        acc = np.zeros((self.grid, self.grid), dtype=float)
        count = 0
        for s in range(n_samples * thinning):
            self._hmc_step()
            if s % thinning == 0:
                # Normalization: phi_p = fft2(phi)/N gives |phi_p|^2 = G~(p).
                phi_p = np.fft.fft2(self.phi) / self.grid
                acc += np.real(phi_p * np.conj(phi_p))
                count += 1
        return acc / max(1, count)

    def exact_propagator(self):
        p = 2.0 * np.pi * np.fft.fftfreq(self.grid)
        px, py = np.meshgrid(p, p, indexing="ij")
        return 1.0 / (4.0 * np.sin(px / 2.0) ** 2 + 4.0 * np.sin(py / 2.0) ** 2 + self.mass ** 2)

    def acceptance_rate(self):
        return self.accepted / max(1, self.proposed)
