// The movements in the cloth folder, by name. Empty the runs list after a change to the cloth, the cut, the hanger or the movement:
// the page then works each one out by itself.
// A name reads: cut, gap between shirts in cm, direction and side (l or r, f or b), which hang (t turns round), how long it rests.
export default {
  runs: [
    'boxy_126_lf_0_s',
    'boxy_126_lf_1_s',
    'boxy_126_lf_2_s',
    'boxy_126_lf_t_l',
    'boxy_126_rb_0_s',
    'boxy_126_rb_1_s',
    'boxy_126_rb_2_s',
    'boxy_126_rb_t_l',
    'drop_126_lf_0_s',
    'drop_126_lf_1_s',
    'drop_126_lf_2_s',
    'drop_126_lf_t_l',
    'drop_126_rb_0_s',
    'drop_126_rb_1_s',
    'drop_126_rb_2_s',
    'drop_126_rb_t_l',
  ],
  points: {
    drop: 8284,
    boxy: 7971,
  },
};
