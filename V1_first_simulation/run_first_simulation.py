"""
Runs the first simulation and the final one with the same shot, and draws both ball paths.

In the first one, the ball flies straight through the net.
"""

import sys
from pathlib import Path

import matplotlib.pyplot as plt

sys.path.append(str(Path(__file__).parent.parent))
import first_simulation as first
import simulation as final

swing = {"racket_angle": 8, "contact_angle": 23}

old = first.hit(first.DEFAULTS | swing)
new = final.hit(swing)
old_path = first.fly(old["velocity"], old["spin"], first.DEFAULTS)
new_path = final.fly(new["velocity"], new["spin"])

print(f"First version: {old['spin_rps']:.0f} rev/s, ball {old['ball_speed']:.1f} m/s")
print(f"Final version: {new['spin_rps']:.0f} rev/s, ball {new['ball_speed']:.1f} m/s")

plt.plot([0, final.TABLE_LENGTH], [0, 0], color="black", linewidth=5)
plt.plot([final.NET, final.NET], [0, final.NET_HEIGHT], color="black", linewidth=3)
plt.plot(old_path[:, 0], old_path[:, 1], color="tab:orange", label="First version")
plt.plot(new_path[:, 0], new_path[:, 1], color="tab:blue", label="Final version")
plt.xlim(-0.4, 3)
plt.ylim(-0.05, 0.4)
plt.xlabel("Distance along the table (m)")
plt.ylabel("Height (m)")
plt.legend()
plt.show()
