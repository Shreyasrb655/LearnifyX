import React, { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal.jsx';
import StackTable from '../../components/common/StackTable.jsx';
import { Users } from 'lucide-react';
import { AdminTitle } from '../../components/admin/AdminGame.jsx';
import BeginnerLabel from '../../components/admin/BeginnerLabel';
import { adminService } from '../../services/admin.service.js';
import api from '../../services/api.js';
import DeviceLockCard from '../../components/admin/DeviceLockCard.jsx';
import { fmtIstWhen } from '../../utils/ist.js';

export default function AdminStudentsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({});
  const [lockVersion, setLockVersion] = useState(0); // reloads the device lock card after a reset


  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      let data;
      // Some endpoints might be under global space instead of adminService directly, or require specific handling
      if ('Students' === 'Subjects') {
        const res = await api.get('/subjects');
        data = res.data.data;
      } else if ('Students' === 'Topics') {
        const res = await api.get('/topics');
        data = res.data.data;
      } else {
        data = await adminService.getStudents(1, 500);
      }
      setItems(data?.students || data || []);
    } catch (err) {
      setError('Failed to fetch students');
    } finally {
      setLoading(false);
    }
  };

  
  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await adminService.createStudent(formData);
      setIsModalOpen(false);
      fetchData();
    } catch (err) {
      alert('Error saving student: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleResetDevice = async (item) => {
    if (!window.confirm(`Reset the device for ${item.name || item.email}? They are signed out, and the next device they log in on becomes theirs.`)) return;
    try {
      await adminService.resetDevice(item.id);
      setItems((list) => list.map((s) => (s.id === item.id ? { ...s, device_label: null, device_registered_at: null } : s)));
      setLockVersion((v) => v + 1);
    } catch (err) {
      alert('Reset failed: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this?')) return;
    try {
      await adminService.deleteStudent(id);
      fetchData();
    } catch (err) {
      alert('Delete failed');
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Students...</div>;
  if (error) return <div className="p-8 text-center text-red-500">{error}</div>;

  return (
    <div className="admin-card p-4 sm:p-6">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <AdminTitle icon={Users} tone="blue" count={items.length}>Students</AdminTitle>
        <button 
          onClick={() => { setFormData({}); setIsModalOpen(true); }}
          className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700"
        >
          Add New
        </button>
      </div>
      
      <div className="mb-6"><DeviceLockCard key={lockVersion} /></div>

      {items.length === 0 ? (
        <div className="text-center p-8 text-slate-500">No students found.</div>
      ) : (
        <StackTable className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Name/Title</th>
                <th className="py-3 px-4">Registered device</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className="border-b border-slate-100 dark:border-slate-700/50">
                  <td className="py-3 px-4"><span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700 dark:bg-slate-700 dark:text-slate-200">#{item.id}</span></td>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-200">
                    {item.name || item.title || item.question_text || item.email || 'Untitled'}
                    {item.beginner_access && <BeginnerLabel />}
                  </td>
                  <td className="py-3 px-4 text-sm text-slate-600 dark:text-slate-300" data-testid="student-device" data-student={item.id}>
                    {item.device_label ? <>{item.device_label}<span className="block text-xs text-slate-500">since {fmtIstWhen(item.device_registered_at)}</span></> : 'None yet'}
                    {Number(item.refused_logins) > 0 && <span className="block text-xs font-bold text-red-600 dark:text-red-400">{item.refused_logins} refused login{Number(item.refused_logins) === 1 ? '' : 's'}</span>}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {item.device_label && (
                      <button onClick={() => handleResetDevice(item)} data-testid="reset-device" data-student={item.id} className="mr-4 text-brand-600 dark:text-brand-300 hover:text-brand-700 dark:hover:text-brand-200 text-sm font-medium">Reset device</button>
                    )}
                    <button onClick={() => handleDelete(item.id)} className="text-red-500 hover:text-red-700 text-sm font-medium">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </StackTable>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={`Add New Student`}>
        <form onSubmit={handleSubmit}>
          
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Name</label>
            <input 
              type="text" 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.name || ''}
              onChange={e => setFormData({...formData, name: e.target.value})}
              required={true}
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Email</label>
            <input 
              type="email" 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.email || ''}
              onChange={e => setFormData({...formData, email: e.target.value})}
              required={true}
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Password</label>
            <input 
              type="password" 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.password || ''}
              onChange={e => setFormData({...formData, password: e.target.value})}
              required={true}
            />
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-gray-500 hover:text-gray-700">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-brand-600 text-white rounded hover:bg-brand-700">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}