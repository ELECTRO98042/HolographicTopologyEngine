"""
kg_hmc.py — Klein-Gordon phi^4 field theory on a 2D periodic lattice, sampled
with Hybrid Monte Carlo. This is the engine's first *falsifiable* QFT kernel:
every observable it produces can be checked against an exact analytic result.

Action (Euclidean, lattice units a=1):
    S[phi] = sum_x [ 1/2 (grad phi)^2 + 1/2 m^2 phi^2 + lambda phi^4 ]

Exact free-field (lambda=0) lattice propagator in momentum space:
    G~(p) = 1 / ( 4 sin^2(p_x/2) + 4 sin^2(p_y/2) + m^2 )

Validation invariant (enforced by tests + convergence harness):
    max_p | G~_measured(p) - G~_exact(p) | < tol * G~_exact(p_max)

HMC details:
    - Leapfrog integrator with JAX autodiff forces (jax.grad of the action).
    - Metropolis accept/reject on the total Hamiltonian (HMC is EXACT
      up to integrator error rejection — no systematic drift).
    - jit/vmap-ready; the sampler holds no Python-side state that breaks jit.
"""
import jax
jax.config.update("jax_enable_x64", True)
import jax.numpy as jnp
from functools import partial

KGHMC_CONFIG = {
    "grid": 16,            # lattice: grid x grid
    "mass": 1.0,           # m (lattice units)
    "lam": 0.0,            # lambda (0 = free field, exact validation available)
    "dt": 0.05,            # leapfrog step
    "n_leapfrog": 20,      # trajectory length => tau = dt * n_leapfrog ~ 1.0
    "burn_in": 200,        # thermalization sweeps to discard
    "measure_every": 5,    # thinning between measurements
}


def lattice_laplacian(phi):
    """Symmetric nearest-neighbor Laplacian with periodic BCs."""
    return (
        jnp.roll(phi, 1, axis=0) + jnp.roll(phi, -1, axis=0) +
        jnp.roll(phi, 1, axis=1) + jnp.roll(phi, -1, axis=1) - 4.0 * phi
    )


@partial(jax.jit, static_argnames=("mass", "lam"))
def action(phi, mass=1.0, lam=0.0):
    """Euclidean action S[phi]. Deterministic and jit-compiled."""
    kinetic = 0.5 * jnp.sum(phi * (-lattice_laplacian(phi)))
    potential = 0.5 * mass ** 2 * jnp.sum(phi ** 2) + lam * jnp.sum(phi ** 4)
    return kinetic + potential


def _grad_action(phi, mass, lam):
    """Force = -grad S (autodiff; no manual force derivation errors)."""
    return -jax.grad(action)(phi, mass, lam)


@partial(jax.jit, static_argnames=("mass", "lam", "n_leapfrog"))
def leapfrog(phi0, pi0, dt, mass, lam, n_leapfrog):
    """Standard leapfrog for HMC; kinetic = 1/2 sum pi^2."""
    phi, pi = phi0, pi0
    pi = pi + 0.5 * dt * _grad_action(phi, mass, lam)
    for _ in range(n_leapfrog):
        phi = phi + dt * pi
        pi = pi + (dt if _ < n_leapfrog - 1 else 0.5 * dt) * _grad_action(phi, mass, lam)
    return phi, pi


class KGHMCSampler:
    """Hybrid Monte Carlo sampler for 2D Klein-Gordon phi^4."""

    def __init__(self, grid=None, mass=None, lam=None, dt=None, n_leapfrog=None, seed=42):
        cfg = KGHMC_CONFIG
        self.grid = grid or cfg["grid"]
        self.mass = mass if mass is not None else cfg["mass"]
        self.lam = lam if lam is not None else cfg["lam"]
        self.dt = dt or cfg["dt"]
        self.n_leapfrog = n_leapfrog or cfg["n_leapfrog"]
        self.key = jax.random.PRNGKey(seed)
        self.phi = jnp.zeros((self.grid, self.grid))
        self.accepted = 0
        self.proposed = 0
        self.provenance = "derived"  # first-principles sampling; validated vs exact propagator

    def _hmc_step(self):
        self.key, k1, k2 = jax.random.split(self.key, 3)
        phi0 = self.phi
        pi0 = jax.random.normal(k1, phi0.shape)

        h0 = 0.5 * jnp.sum(pi0 ** 2) + action(phi0, self.mass, self.lam)
        phi1, pi1 = leapfrog(phi0, pi0, self.dt, self.mass, self.lam, self.n_leapfrog)
        h1 = 0.5 * jnp.sum(pi1 ** 2) + action(phi1, self.mass, self.lam)

        dH = h0 - h1  # accept if new H <= old H (Euclidean: probability e^{-S})
        accept = jax.random.uniform(k2) < jnp.exp(jnp.minimum(0.0, dH))
        self.phi = jnp.where(accept, phi1, phi0)
        self.proposed += 1
        self.accepted += int(accept)

    def thermalize(self, n_sweeps=None):
        for _ in range(n_sweeps or 200):
            self._hmc_step()
        return self

    def measure_propagator(self, n_samples=200, thinning=None):
        """Ensemble-average the momentum-space two-point function."""
        thin = thinning or KGHMC_CONFIG["measure_every"]
        grid = self.grid
        acc = jnp.zeros((grid, grid))
        count = 0
        for s in range(n_samples * thin):
            self._hmc_step()
            if s % thin == 0:
                # Normalization: phi_p = fft2(phi)/N gives |phi_p|^2 = G~(p).
                phi_p = jnp.fft.fft2(self.phi) / grid
                acc = acc + jnp.real(phi_p * jnp.conj(phi_p))
                count += 1
        return acc / max(1, count)

    def exact_propagator(self):
        """Exact free-field lattice propagator G~(p) for the current mass."""
        grid = self.grid
        p = 2.0 * jnp.pi * jnp.fft.fftfreq(grid)  # lattice momenta
        px, py = jnp.meshgrid(p, p, indexing="ij")
        return 1.0 / (4.0 * jnp.sin(px / 2.0) ** 2 + 4.0 * jnp.sin(py / 2.0) ** 2 + self.mass ** 2)

    def acceptance_rate(self):
        return self.accepted / max(1, self.proposed)
